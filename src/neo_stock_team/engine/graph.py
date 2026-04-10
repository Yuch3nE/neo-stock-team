from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any, cast

from langchain_core.runnables import RunnableConfig
from langgraph.graph import END, START, StateGraph

from neo_stock_team.engine.collector import (
    COLLECTOR_DEPARTMENT_ID,
    COLLECTOR_STEP_ID,
    CollectorConfig,
    collector_config_from_model,
    inject_collector_step,
    run_collector,
)
from neo_stock_team.engine.department import is_auto_department, make_auto_department_id, run_department
from neo_stock_team.engine.events import DEPARTMENT_COMPLETED, DEPARTMENT_START, DepartmentEventEmitter
from neo_stock_team.engine.state import RunInfo, StepRuntimeInfo, TopologyInfo, WorkflowState
from neo_stock_team.engine.topology import (
    compute_latest_upstream_results,
    find_ready_steps,
    find_terminal_steps,
    parse_topology,
    validate_dag,
)
from neo_stock_team.engine.types import DepartmentResultPackage
from neo_stock_team.repositories.department import get_department
from neo_stock_team.repositories.collector import get_collector
from neo_stock_team.repositories.result import create_result_doc
from neo_stock_team.repositories.run import create_step_run, get_workflow_run, update_run_status, update_step_run

if TYPE_CHECKING:
    from langchain_mcp_adapters.client import MultiServerMCPClient
    from langgraph.graph.state import CompiledStateGraph
    from sqlalchemy.ext.asyncio import AsyncSession

    from neo_stock_team.engine.events import EventEmitter
    from neo_stock_team.models.run import StepRun
    from neo_stock_team.schemas.workflow import StepConfig

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Config snapshot
# ---------------------------------------------------------------------------


def snapshot_workflow_config(
    workflow: Any,
    agents: list[Any],
    departments: list[Any],
    collectors: list[Any] | None = None,
    mcp_servers: list[Any] | None = None,
    api_tools: list[Any] | None = None,
) -> tuple[dict[str, Any], str]:
    """序列化完整运行时配置并计算 SHA-256 哈希。

    Returns:
        (config_json, config_snapshot_hash)。
        config_json 写入 workflow_runs.config_snapshot_json（由调用方负责）。
        config_snapshot_hash 存入 RunInfo 供快速对比。
    """

    def _to_jsonable(obj: Any) -> Any:
        if obj is None or isinstance(obj, (str, int, float, bool)):
            return obj
        if isinstance(obj, datetime):
            return obj.isoformat()
        if isinstance(obj, dict):
            return {str(k): _to_jsonable(v) for k, v in obj.items()}
        if isinstance(obj, (list, tuple, set)):
            return [_to_jsonable(v) for v in obj]
        if hasattr(obj, "__dict__"):
            data = {
                k: _to_jsonable(v)
                for k, v in vars(obj).items()
                if not k.startswith("_")
            }
            if data:
                return data
            # 兼容测试里使用类属性定义的轻量 fake 对象。
            return {
                attr: _to_jsonable(value)
                for attr in dir(obj)
                if not attr.startswith("_")
                and not callable(value := getattr(obj, attr))
            }
        return str(obj)

    def _index_snapshot_items(items: list[Any]) -> dict[str, Any]:
        indexed: dict[str, Any] = {}
        for item in items:
            item_id = None
            if isinstance(item, dict):
                item_id = item.get("id")
            elif hasattr(item, "id"):
                item_id = getattr(item, "id")
            if item_id:
                indexed[str(item_id)] = _to_jsonable(item)
        return indexed

    config = {
        "workflow": _to_jsonable(workflow),
        "agents": _index_snapshot_items(agents),
        "departments": _index_snapshot_items(departments),
    }
    if collectors is not None:
        config["collectors"] = _index_snapshot_items(collectors)
    if mcp_servers is not None:
        config["mcp_servers"] = _index_snapshot_items(mcp_servers)
    if api_tools is not None:
        config["api_tools"] = _index_snapshot_items(api_tools)
    config_str = json.dumps(config, sort_keys=True)
    config_hash = hashlib.sha256(config_str.encode()).hexdigest()[:16]
    return config, config_hash


# ---------------------------------------------------------------------------
# Workflow 最终输出
# ---------------------------------------------------------------------------


def extract_workflow_output(state: WorkflowState) -> list[DepartmentResultPackage]:
    """提取 DAG 终端节点的最新结果包，按 step_id 字典序排列。

    设计文档 §6.5。
    """
    topology = state["topology"]
    terminal_steps = find_terminal_steps(topology)
    upstream_pool = state.get("upstream_results") or {}
    result: list[DepartmentResultPackage] = []
    for step_id in terminal_steps:
        packages = upstream_pool.get(step_id)
        if packages:
            result.append(packages[-1])
    return result


# ---------------------------------------------------------------------------
# Graph 节点：prepare_step
# ---------------------------------------------------------------------------


def prepare_step(state: WorkflowState) -> dict[str, Any]:
    """调度节点：找出就绪 step 并标记为 running。

    设计文档 §6.3.2：
    1. 检查 run.status - 若 cancelled/failed 则直接返回，触发 __end__
    2. 找出所有上游已完成且自身为 pending 的 step
    3. 标记就绪 step 为 running

    Returns:
        {step_runtime: <标记为 running 的 step 的更新>}
    """
    run_status = state["run"]["status"]
    if run_status in ("cancelled", "failed", "interrupted"):
        logger.info("prepare_step: run status=%s, stopping", run_status)
        return {}

    topology: TopologyInfo = state["topology"]
    step_runtime: dict[str, StepRuntimeInfo] = state.get("step_runtime") or {}

    ready_steps = find_ready_steps(topology, step_runtime)
    if not ready_steps:
        return {}

    now = datetime.now(UTC).isoformat()
    new_runtime: dict[str, StepRuntimeInfo] = {}
    for step_id in ready_steps:
        existing = step_runtime.get(step_id)
        updated: StepRuntimeInfo = {
            "step_id": step_id,
            "department_id": existing["department_id"] if existing else "",
            "agent_id": existing["agent_id"] if existing else None,
            "collector_id": existing["collector_id"] if existing else None,
            "work_mode": existing["work_mode"] if existing else None,
            "on_failure": existing["on_failure"] if existing else None,
            "status": "running",
            "started_at": now,
            "ended_at": None,
        }
        new_runtime[step_id] = updated

    return {"step_runtime": new_runtime}


# ---------------------------------------------------------------------------
# Routing function
# ---------------------------------------------------------------------------


def _route_ready_steps(state: WorkflowState) -> list[str] | str:
    """条件边路由函数：派发当前处于 running 状态的 step 到对应 exec 节点。

    返回列表实现并行分支；
    无 running step 时返回 "__end__" 结束 Workflow。
    """
    step_runtime: dict[str, StepRuntimeInfo] = state.get("step_runtime") or {}
    running = [
        f"exec_{step_id}"
        for step_id, info in step_runtime.items()
        if info.get("status") == "running"
    ]
    if not running:
        return "__end__"
    return running


# ---------------------------------------------------------------------------
# Execute step factory
# ---------------------------------------------------------------------------


def _make_execute_fn(step_config: StepConfig) -> Any:
    """工厂函数：生成 per-step 节点的 async 执行函数。

    闭包捕获 step_config，节点通过 config["configurable"] 取运行时依赖：
    - session: AsyncSession
    - event_emitter: EventEmitter | None
    - mcp_client: MultiServerMCPClient | None
    """
    step_id = step_config.id
    on_failure = step_config.on_failure or "fail_workflow"

    async def execute_step(
        state: WorkflowState,
        config: RunnableConfig,
    ) -> dict[str, Any]:
        configurable = config.get("configurable") or {}
        session: AsyncSession | None = configurable.get("session")
        event_emitter: EventEmitter | None = configurable.get("event_emitter")
        mcp_client: MultiServerMCPClient | None = configurable.get("mcp_client")
        collector_config: CollectorConfig | None = configurable.get("collector_config")
        workflow_step_configs: list[StepConfig] = configurable.get("workflow_step_configs") or []
        agent_lookup: dict[str, Any] = configurable.get("agent_lookup") or {}
        department_lookup: dict[str, Any] = configurable.get("department_lookup") or {}
        collector_exclusive_tool_sources: list[dict[str, Any]] = (
            configurable.get("collector_exclusive_tool_sources") or []
        )

        # 确定 department_id
        if step_config.collector:
            department_id = COLLECTOR_DEPARTMENT_ID
        elif step_config.agent:
            department_id = make_auto_department_id(step_config.agent)
        else:
            department_id = step_config.department
            if department_id is None:
                msg = f"execute_step({step_id!r}): step 缺少 agent、department 和 collector 配置"
                raise ValueError(msg)

        # 提取上游结果
        latest_upstream = compute_latest_upstream_results(state, step_id)

        # 首个 step（无上游）时传入 user_input
        user_input: str | None = None
        if not latest_upstream:
            run_info = state.get("run") or {}
            user_input = run_info.get("user_input")  # type: ignore[assignment]

        now = datetime.now(UTC).isoformat()
        workflow_run_id: str = state["run"]["workflow_run_id"]
        step_run: StepRun | None = None

        try:
            if session is None:
                msg = f"execute_step({step_id!r}): session is required but not provided in configurable"
                raise RuntimeError(msg)

            # 确定 work_mode（从 Department 配置中读取；auto-dept 无对应记录）
            work_mode: str | None = None
            if step_config.collector:
                work_mode = "collector"
            elif not is_auto_department(department_id):
                dept_rec = await get_department(session, department_id)
                if dept_rec is not None:
                    work_mode = dept_rec.work_mode

            # 写入 step_runs（开始）
            step_run = await create_step_run(
                session,
                workflow_run_id=workflow_run_id,
                step_id=step_id,
                department_id=department_id,
                agent_id=step_config.agent,
                collector_id=step_config.collector,
                work_mode=work_mode,
                status="running",
                current_phase="collecting" if step_config.collector else "collaboration",
                started_at=datetime.now(UTC),
            )

            # 更新 workflow_runs.current_step_id
            run_rec = await get_workflow_run(session, workflow_run_id)
            if run_rec is not None:
                await update_run_status(session, run_rec, current_step_id=step_id)

            if step_config.collector:
                active_collector_config = collector_config
                if active_collector_config is None or active_collector_config.id != step_config.collector:
                    collector_model = await get_collector(session, step_config.collector)
                    if collector_model is None:
                        msg = f"execute_step({step_id!r}): collector {step_config.collector!r} 不存在"
                        raise RuntimeError(msg)
                    active_collector_config = collector_config_from_model(collector_model)
                if event_emitter:
                    event_emitter.emit(
                        DEPARTMENT_START,
                        {
                            "department_id": COLLECTOR_DEPARTMENT_ID,
                            "department_name": active_collector_config.name,
                            "step_id": step_id,
                        },
                    )
                # 用 DepartmentEventEmitter 包装，确保 streaming_delta 等事件携带 department_id
                collector_emitter = (
                    DepartmentEventEmitter(event_emitter, COLLECTOR_DEPARTMENT_ID, active_collector_config.name, step_id=step_id)
                    if event_emitter
                    else None
                )
                result_package = await run_collector(
                    collector=active_collector_config,
                    workflow_steps=workflow_step_configs,
                    agent_lookup=agent_lookup,
                    department_lookup=department_lookup,
                    step_id=step_id,
                    user_input=user_input,
                    session=session,
                    event_emitter=collector_emitter,
                    mcp_client=mcp_client,
                    workflow_started_at=state["run"].get("started_at"),
                )
                if event_emitter:
                    event_emitter.emit(
                        DEPARTMENT_COMPLETED,
                        {
                            "department_id": COLLECTOR_DEPARTMENT_ID,
                            "step_id": step_id,
                            "final_result_preview": result_package["final_result"][:200],
                            "final_result": result_package["final_result"],
                        },
                    )
            else:
                run_department_kwargs = {
                    "department_id": department_id,
                    "step_id": step_id,
                    "upstream_results": latest_upstream if latest_upstream else None,
                    "user_input": user_input,
                    "session": session,
                    "event_emitter": event_emitter,
                    "mcp_client": mcp_client,
                    "workflow_started_at": state["run"].get("started_at"),
                }
                if collector_exclusive_tool_sources:
                    run_department_kwargs["excluded_tool_sources"] = collector_exclusive_tool_sources
                result_package = await run_department(**run_department_kwargs)

            # 写入 result_docs
            await create_result_doc(
                session,
                workflow_run_id=workflow_run_id,
                step_run_id=step_run.id,
                source_type="collector" if step_config.collector else "department",
                source_id=step_config.collector or department_id,
                doc_type="final_result",
                content=result_package["final_result"],
            )
            if result_package["data_attachments"]:
                for att in result_package["data_attachments"]:
                    await create_result_doc(
                        session,
                        workflow_run_id=workflow_run_id,
                        step_run_id=step_run.id,
                        source_type="collector" if step_config.collector else "department",
                        source_id=step_config.collector or department_id,
                        doc_type="data_attachment",
                        title=att["title"],
                        content=att["content"],
                    )

            # 更新 step_runs（完成）
            await update_step_run(
                session, step_run, status="completed", current_phase="completed", ended_at=datetime.now(UTC)
            )

            completed_runtime: StepRuntimeInfo = {
                "step_id": step_id,
                "department_id": department_id,
                "agent_id": step_config.agent,
                "collector_id": step_config.collector,
                "work_mode": work_mode,
                "on_failure": on_failure,
                "status": "completed",
                "started_at": None,
                "ended_at": now,
            }

            logger.info("execute_step %s: completed", step_id)

            return {
                "upstream_results": {step_id: [result_package]},
                "step_runtime": {step_id: completed_runtime},
            }

        except Exception as exc:
            logger.exception("execute_step %s failed", step_id)

            if step_run is not None and session is not None:
                try:
                    failed_phase = "skipped" if on_failure == "skip_and_continue" else "failed"
                    await update_step_run(session, step_run, status=failed_phase, ended_at=datetime.now(UTC))
                except Exception:
                    logger.exception("execute_step %s: failed to update step_run on error", step_id)

            if on_failure == "skip_and_continue":
                # 注入失败占位包，下游继续
                placeholder = DepartmentResultPackage(
                    department_id=department_id,
                    step_id=step_id,
                    final_result="[上游 step 执行失败，相关数据缺失，请基于现有信息工作]",
                    data_attachments=None,
                    completed_at=now,
                )
                skipped_runtime: StepRuntimeInfo = {
                    "step_id": step_id,
                    "department_id": department_id,
                    "agent_id": step_config.agent,
                    "collector_id": step_config.collector,
                    "work_mode": None,
                    "on_failure": on_failure,
                    "status": "skipped",
                    "started_at": None,
                    "ended_at": now,
                }
                logger.info("execute_step %s: skip_and_continue, injecting placeholder", step_id)
                return {
                    "upstream_results": {step_id: [placeholder]},
                    "step_runtime": {step_id: skipped_runtime},
                }
            else:
                # fail_workflow: 标记 step + run 为 failed，prepare_step 检测到后停止
                failed_runtime: StepRuntimeInfo = {
                    "step_id": step_id,
                    "department_id": department_id,
                    "agent_id": step_config.agent,
                    "collector_id": step_config.collector,
                    "work_mode": None,
                    "on_failure": on_failure,
                    "status": "failed",
                    "started_at": None,
                    "ended_at": now,
                }
                existing_run = state.get("run") or {}
                reason = str(exc) if exc else f"step {step_id!r} 执行失败"
                failed_run: RunInfo = {
                    **existing_run,  # type: ignore[misc]
                    "status": "failed",
                    "failure_reason": reason,
                }
                return {
                    "run": failed_run,
                    "step_runtime": {step_id: failed_runtime},
                }

    execute_step.__name__ = f"exec_{step_id}"
    return execute_step


# ---------------------------------------------------------------------------
# CompiledWorkflowGraph
# ---------------------------------------------------------------------------


@dataclass
class CompiledWorkflowGraph:
    """build_workflow_graph 的返回值，封装已编译 graph 及其启动数据。

    代替直接猴子补丁 CompiledStateGraph 的私有属性。
    """

    compiled: CompiledStateGraph
    initial_step_runtime: dict[str, StepRuntimeInfo]
    topology: TopologyInfo

    async def aget_state(self, config: RunnableConfig) -> Any:
        """委托给底层已编译 graph 查询最新 checkpoint state。"""
        return await self.compiled.aget_state(config)


# ---------------------------------------------------------------------------
# Graph 构建入口
# ---------------------------------------------------------------------------


def build_workflow_graph(
    step_configs: list[StepConfig],
    *,
    collector_id: str | None = None,
    checkpointer: Any = None,
) -> CompiledWorkflowGraph:
    """构建 Workflow DAG 的 LangGraph StateGraph 并编译。

    Args:
        step_configs: Workflow 的 step 配置列表（已通过 StepConfig 校验）。
        checkpointer: LangGraph checkpointer（可选，生产环境传入 AsyncSqliteSaver）。

    Returns:
        编译好的 CompiledStateGraph，通过 config["configurable"] 注入运行时依赖。

    Graph 结构：
        START → prepare_step → [conditional: _route_ready_steps]
                                   ├── exec_{step_id_1} ──→ prepare_step
                                   ├── exec_{step_id_2} ──→ prepare_step
                                   └── __end__
    """
    # 校验 DAG 结构
    runtime_step_configs = inject_collector_step(step_configs, collector_id)

    topology = parse_topology(runtime_step_configs)
    validate_dag(topology)

    # 初始化 step_runtime：所有 step 初始为 pending
    initial_step_runtime: dict[str, StepRuntimeInfo] = {}
    for step in runtime_step_configs:
        if step.collector:
            department_id = COLLECTOR_DEPARTMENT_ID
        else:
            department_id = make_auto_department_id(step.agent) if step.agent else (step.department or "")
        initial_step_runtime[step.id] = StepRuntimeInfo(
            step_id=step.id,
            department_id=department_id,
            agent_id=step.agent,
            collector_id=step.collector,
            work_mode=None,
            on_failure=step.on_failure or "fail_workflow",
            status="pending",
            started_at=None,
            ended_at=None,
        )

    # 构建路由 mapping：step_id → exec 节点名
    exec_node_names = {step.id: f"exec_{step.id}" for step in runtime_step_configs}
    route_mapping = {**{name: name for name in exec_node_names.values()}, "__end__": END}

    # StateGraph 构建
    graph = StateGraph(WorkflowState)
    graph.add_node("prepare_step", prepare_step)

    for step in runtime_step_configs:
        exec_fn = _make_execute_fn(step)
        graph.add_node(f"exec_{step.id}", exec_fn)

    # 边连接
    graph.add_edge(START, "prepare_step")
    graph.add_conditional_edges("prepare_step", _route_ready_steps, cast(dict[Any, str], route_mapping))
    for step in runtime_step_configs:
        graph.add_edge(f"exec_{step.id}", "prepare_step")

    # 编译
    compiled = graph.compile(checkpointer=checkpointer)

    return CompiledWorkflowGraph(
        compiled=compiled,
        initial_step_runtime=initial_step_runtime,
        topology=topology,
    )


# ---------------------------------------------------------------------------
# 便捷运行入口
# ---------------------------------------------------------------------------


async def run_workflow_graph(
    compiled_graph: CompiledWorkflowGraph,
    *,
    run_info: RunInfo,
    session: AsyncSession,
    event_emitter: EventEmitter | None = None,
    mcp_client: MultiServerMCPClient | None = None,
    collector_config: CollectorConfig | None = None,
    workflow_step_configs: list[StepConfig] | None = None,
    agent_lookup: dict[str, Any] | None = None,
    department_lookup: dict[str, Any] | None = None,
) -> WorkflowState:
    """运行已编译的 Workflow graph，返回最终 state。

    通过 config["configurable"] 传入运行时依赖（session, event_emitter, mcp_client）。
    thread_id 使用 workflow_run_id 绑定 checkpointer。
    """
    topology = compiled_graph.topology
    initial_step_runtime = compiled_graph.initial_step_runtime

    initial_state: WorkflowState = {
        "run": run_info,
        "topology": topology,
        "upstream_results": {},
        "step_runtime": initial_step_runtime,
    }

    config: RunnableConfig = {
        "configurable": {
            "thread_id": run_info["workflow_run_id"],
            "session": session,
            "event_emitter": event_emitter,
            "mcp_client": mcp_client,
            "collector_config": collector_config,
            "workflow_step_configs": workflow_step_configs or [],
            "agent_lookup": agent_lookup or {},
            "department_lookup": department_lookup or {},
            "collector_exclusive_tool_sources": collector_config.exclusive_tool_sources if collector_config else [],
        }
    }

    final_state = cast(WorkflowState, await compiled_graph.compiled.ainvoke(initial_state, config=config))
    return final_state
