from __future__ import annotations

from typing import Annotated, Literal

from typing_extensions import TypedDict

from neo_stock_team.engine.types import DepartmentResultPackage

# ---------------------------------------------------------------------------
# 基础信息 TypedDicts
# ---------------------------------------------------------------------------


class RunInfo(TypedDict):
    """Workflow 运行全局信息。"""

    workflow_run_id: str
    workflow_id: str
    status: Literal["pending", "running", "completed", "failed", "cancelled", "interrupted"]
    user_input: str
    config_snapshot_hash: str
    failure_reason: str | None
    started_at: str
    """Workflow 开始执行时的 ISO 8601 时间戳（UTC），用于注入 agent prompt 中告知当前时间。"""


class TopologyInfo(TypedDict):
    """Workflow DAG 拓扑信息，启动时由配置初始化，运行期只读。"""

    steps: list[str]
    """所有 step_id 列表（按声明顺序）。"""

    dependencies: dict[str, list[str]]
    """step_id → 上游 step_id 列表（直接前置依赖）。"""


class StepRuntimeInfo(TypedDict):
    """单个 step 的运行状态。"""

    step_id: str
    department_id: str
    """真实 Department id 或合成 id（__auto_dept_{agent_id}）。"""

    agent_id: str | None
    """仅 agent: step 有值，department: step 为 None。"""

    collector_id: str | None
    """仅隐藏 __collector__ step 有值，其余为 None。"""

    work_mode: str | None
    """work_mode 名称，来自 Department 配置。"""

    on_failure: str | None
    """失败策略：fail_workflow | skip_and_continue。"""

    status: Literal["pending", "running", "completed", "failed", "skipped"]
    started_at: str | None
    ended_at: str | None


# ---------------------------------------------------------------------------
# Reducer 函数
# ---------------------------------------------------------------------------


def merge_upstream_results(
    existing: dict[str, list[DepartmentResultPackage]],
    new: dict[str, list[DepartmentResultPackage]],
) -> dict[str, list[DepartmentResultPackage]]:
    """按 step_id 追加结果包，不覆盖已有记录（用于并行分支汇聚）。

    设计文档 §6.3.1：
    - 同一 step_id 允许有多个版本（重试场景），取 [-1] 得最新版本
    - 并行分支分别写入，通过此 reducer 合并
    """
    merged: dict[str, list[DepartmentResultPackage]] = {**existing}
    for step_id, packages in new.items():
        if step_id not in merged:
            merged[step_id] = []
        merged[step_id].extend(packages)
    return merged


def merge_step_runtime(
    existing: dict[str, StepRuntimeInfo],
    new: dict[str, StepRuntimeInfo],
) -> dict[str, StepRuntimeInfo]:
    """按 step_id 覆盖（同一 step 后写优先）。"""
    return {**existing, **new}


# ---------------------------------------------------------------------------
# WorkflowState TypedDict
# ---------------------------------------------------------------------------


class WorkflowState(TypedDict):
    """LangGraph graph 的 state schema。

    承载两类信息：
    1. Workflow 运行信息（run, topology）
    2. 跨 Department 流转的结果包（upstream_results, step_runtime）
    """

    run: RunInfo
    topology: TopologyInfo

    upstream_results: Annotated[
        dict[str, list[DepartmentResultPackage]],
        merge_upstream_results,
    ]
    """step_id → 历史结果包列表（reducer 合并并行分支）。"""

    step_runtime: Annotated[
        dict[str, StepRuntimeInfo],
        merge_step_runtime,
    ]
    """step_id → 运行状态（reducer 合并并行分支）。"""
