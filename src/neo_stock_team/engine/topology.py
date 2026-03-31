from __future__ import annotations

from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from neo_stock_team.engine.state import StepRuntimeInfo, TopologyInfo, WorkflowState
    from neo_stock_team.engine.types import DepartmentResultPackage
    from neo_stock_team.schemas.workflow import StepConfig


# ---------------------------------------------------------------------------
# 拓扑解析
# ---------------------------------------------------------------------------


def parse_topology(steps: list[StepConfig]) -> TopologyInfo:
    """从 StepConfig 列表解析 TopologyInfo。

    steps 列表维持声明顺序；dependencies 来自各 step 的 depends_on 字段。
    """
    from neo_stock_team.engine.state import TopologyInfo

    step_ids = [s.id for s in steps]
    dependencies: dict[str, list[str]] = {s.id: list(s.depends_on) for s in steps}
    return TopologyInfo(steps=step_ids, dependencies=dependencies)


# ---------------------------------------------------------------------------
# DAG 校验
# ---------------------------------------------------------------------------


def validate_dag(topology: TopologyInfo) -> None:
    """校验 DAG 合法性：无环、所有依赖 step 存在。

    Raises:
        ValueError: 依赖 step 不存在或存在有向环。
    """
    step_set = set(topology["steps"])

    # 1. 校验所有依赖 step 存在
    for step_id, deps in topology["dependencies"].items():
        for dep in deps:
            if dep not in step_set:
                msg = f"step {step_id!r} 依赖了不存在的 step {dep!r}"
                raise ValueError(msg)

    # 2. 检测有向环（迭代 DFS 着色，避免深层 DAG 导致 RecursionError）
    WHITE, GRAY, BLACK = 0, 1, 2
    color: dict[str, int] = {s: WHITE for s in topology["steps"]}

    # 栈帧：(node, deps_list, 当前处理索引)
    for start in topology["steps"]:
        if color[start] != WHITE:
            continue
        color[start] = GRAY
        stack: list[tuple[str, list[str], int]] = [
            (start, list(topology["dependencies"].get(start, [])), 0)
        ]
        while stack:
            node, deps, idx = stack[-1]
            if idx < len(deps):
                stack[-1] = (node, deps, idx + 1)
                dep = deps[idx]
                if color[dep] == GRAY:
                    msg = f"DAG 中存在环路（经过 {dep!r}）"
                    raise ValueError(msg)
                if color[dep] == WHITE:
                    color[dep] = GRAY
                    stack.append((dep, list(topology["dependencies"].get(dep, [])), 0))
            else:
                color[node] = BLACK
                stack.pop()


# ---------------------------------------------------------------------------
# 拓扑排序
# ---------------------------------------------------------------------------


def topological_sort(topology: TopologyInfo) -> list[str]:
    """返回满足依赖顺序的 step_id 列表（Kahn 算法）。

    调用前应先 validate_dag()。
    """
    in_degree: dict[str, int] = {s: 0 for s in topology["steps"]}
    # 建立 "谁是我的后继" 图（反向 dependencies）
    successors: dict[str, list[str]] = {s: [] for s in topology["steps"]}
    for step_id, deps in topology["dependencies"].items():
        for dep in deps:
            successors[dep].append(step_id)
            in_degree[step_id] += 1

    queue = [s for s in topology["steps"] if in_degree[s] == 0]
    result: list[str] = []

    while queue:
        node = queue.pop(0)
        result.append(node)
        for succ in successors[node]:
            in_degree[succ] -= 1
            if in_degree[succ] == 0:
                queue.append(succ)

    if len(result) != len(topology["steps"]):
        msg = "DAG 拓扑排序失败（存在环路）"
        raise ValueError(msg)
    return result


# ---------------------------------------------------------------------------
# 就绪 step 查找
# ---------------------------------------------------------------------------


def find_ready_steps(
    topology: TopologyInfo,
    step_runtime: dict[str, StepRuntimeInfo],
) -> list[str]:
    """返回所有上游已完成（completed/skipped）且自身状态为 pending 的 step。

    按拓扑排序维持稳定顺序，便于线性 DAG 的确定性执行。
    """
    completed_statuses = {"completed", "skipped"}
    ready: list[str] = []
    for step_id in topology["steps"]:
        info = step_runtime.get(step_id)
        current_status = info["status"] if info else "pending"
        if current_status != "pending":
            continue
        deps = topology["dependencies"].get(step_id, [])
        if all(
            step_runtime.get(d, {}).get("status") in completed_statuses  # type: ignore[arg-type]
            for d in deps
        ):
            ready.append(step_id)
    return ready


# ---------------------------------------------------------------------------
# 终端节点查找
# ---------------------------------------------------------------------------


def find_terminal_steps(topology: TopologyInfo) -> list[str]:
    """返回无下游依赖的 step（终端节点），按 step_id 字典序排列。"""
    # 从 dependencies 中找出所有被依赖的 step（有后继者）
    has_successor: set[str] = set()
    for deps in topology["dependencies"].values():
        has_successor.update(deps)
    terminals = [s for s in topology["steps"] if s not in has_successor]
    return sorted(terminals)


# ---------------------------------------------------------------------------
# 上游结果提取
# ---------------------------------------------------------------------------


def compute_latest_upstream_results(
    state: WorkflowState,
    step_id: str,
) -> dict[str, DepartmentResultPackage]:
    """从 upstream_results 池中提取当前 step 的直接上游最新结果包。

    设计文档 §6.4：
    - 按 topology.dependencies[current_step_id] 确定直接上游
    - 从 upstream_results 中取每个上游的最新结果包（[-1]）
    - 返回 {step_id: DepartmentResultPackage}
    - 无上游时返回空 dict
    """
    deps = state["topology"]["dependencies"].get(step_id, [])
    if not deps:
        return {}

    upstream_results_pool = state.get("upstream_results") or {}
    result: dict[str, DepartmentResultPackage] = {}
    for dep_step_id in deps:
        packages = upstream_results_pool.get(dep_step_id)
        if packages:
            result[dep_step_id] = packages[-1]  # 最新版本
    return result


# ---------------------------------------------------------------------------
# Dependency 合法性检查（供 find_ready_steps 使用）
# ---------------------------------------------------------------------------


def is_upstream_failed(
    topology: TopologyInfo,
    step_runtime: dict[str, StepRuntimeInfo],
    step_id: str,
) -> str | None:
    """检查是否有上游 step 以 failed 状态完成。

    Returns:
        若有上游 failed，返回该 step_id；否则返回 None。
    """
    deps = topology["dependencies"].get(step_id, [])
    for dep in deps:
        dep_status = step_runtime.get(dep, {}).get("status")  # type: ignore[arg-type]
        if dep_status == "failed":
            return dep
    return None


def serialize_topology(topology: TopologyInfo) -> dict[str, Any]:
    """将 TopologyInfo 序列化为 JSON 可序列化的 dict。"""
    return {
        "steps": topology["steps"],
        "dependencies": topology["dependencies"],
    }
