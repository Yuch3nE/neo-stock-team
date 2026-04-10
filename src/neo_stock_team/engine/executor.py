"""Workflow 后台执行器。

由 API 端点通过 asyncio.create_task() 启动，与 HTTP 请求解耦。
通过 EventEmitter 回调将执行事件桥接到 EventBus（SSE 分发）+ DB（持久化）。

设计文档 §14.1。
"""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime
from typing import Any

from neo_stock_team.config import get_settings
from neo_stock_team.db.session import async_session_factory
from neo_stock_team.engine.collector import collector_config_from_model
from neo_stock_team.schemas.base import APP_TIMEZONE
from neo_stock_team.engine.events import (
    AGENT_COMPLETED,
    AGENT_LLM_END,
    AGENT_LLM_START,
    AGENT_STREAMING_DELTA,
    AGENT_TOOL_CALLING,
    AGENT_TOOL_RESULT,
    DEBATE_JUDGE_EVALUATION,
    DEBATE_JUDGE_VERDICT,
    DEBATE_ROUND_START,
    DEPARTMENT_COMPLETED,
    DEPARTMENT_MANAGER_START,
    DEPARTMENT_MEMBER_COMPLETED,
    DEPARTMENT_MEMBER_START,
    DEPARTMENT_START,
    EventEmitter,
    event_bus,
)
from neo_stock_team.engine.graph import build_workflow_graph, run_workflow_graph, snapshot_workflow_config
from neo_stock_team.engine.context_vars import WORKFLOW_OWNER_ID
from neo_stock_team.engine.synthesizer import SYNTHESIZER_DEPARTMENT_ID, synthesize_workflow_report
from neo_stock_team.engine.state import RunInfo
from neo_stock_team.repositories.api_tool import get_api_tool
from neo_stock_team.repositories.agent import list_agents
from neo_stock_team.repositories.collector import get_collector
from neo_stock_team.repositories.department import list_departments
from neo_stock_team.repositories.mcp_server import get_mcp_server
from neo_stock_team.repositories.observability import insert_observability_event
from neo_stock_team.repositories.result import create_result_doc
from neo_stock_team.repositories.run import get_workflow_run, update_run_status
from neo_stock_team.repositories.workflow import get_workflow
from neo_stock_team.schemas.workflow import StepConfig
from neo_stock_team.tools.mcp_manager import build_workflow_mcp_client

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# 事件分类
# ---------------------------------------------------------------------------

# 高频纯流式事件：仅走 SSE，不写 observability_events 表，避免写放大
_STREAMING_ONLY_EVENTS: frozenset[str] = frozenset(
    {
        AGENT_LLM_START,
        AGENT_STREAMING_DELTA,
        AGENT_LLM_END,
        AGENT_TOOL_CALLING,
        AGENT_TOOL_RESULT,
        DEBATE_JUDGE_EVALUATION,
    }
)

# 业务状态变更事件：写 DB + SSE（持久化可供断线重连回放）
_PERSISTENT_EVENTS: frozenset[str] = frozenset(
    {
        DEPARTMENT_START,
        DEPARTMENT_MEMBER_START,
        DEPARTMENT_MEMBER_COMPLETED,
        DEPARTMENT_MANAGER_START,
        DEPARTMENT_COMPLETED,
        AGENT_COMPLETED,
        DEBATE_ROUND_START,
        DEBATE_JUDGE_VERDICT,
    }
)

# ---------------------------------------------------------------------------
# 活跃运行注册表（用于取消）
# ---------------------------------------------------------------------------

_active_runs: dict[str, asyncio.Task[None]] = {}


def get_active_run_task(workflow_run_id: str) -> asyncio.Task[None] | None:
    """返回指定 workflow_run_id 的后台任务（如果仍在执行）。"""
    return _active_runs.get(workflow_run_id)


def cancel_run(workflow_run_id: str) -> bool:
    """取消指定 workflow_run_id 的后台任务。返回 True 表示成功发送取消信号。"""
    task = _active_runs.get(workflow_run_id)
    if task and not task.done():
        task.cancel()
        return True
    return False


def _collect_workflow_agent_ids(workflow: Any, agents: list[Any], departments: list[Any]) -> set[str]:
    agent_ids: set[str] = set()
    department_map = {department.id: department for department in departments}

    for step in workflow.steps or []:
        agent_id = step.get("agent")
        department_id = step.get("department")
        if agent_id:
            agent_ids.add(agent_id)
        if not department_id:
            continue
        department = department_map.get(department_id)
        if department is None:
            continue
        agent_ids.update(department.member_agent_ids or [])
        if department.manager_agent_id:
            agent_ids.add(department.manager_agent_id)
        if department.judge_agent_id:
            agent_ids.add(department.judge_agent_id)
    return {agent_id for agent_id in agent_ids if agent_id}


def _collect_workflow_tool_sources(
    workflow: Any,
    agents: list[Any],
    departments: list[Any],
    collector: Any | None = None,
) -> list[dict[str, Any]]:
    agent_map = {agent.id: agent for agent in agents}
    sources: list[dict[str, Any]] = []
    seen: set[str] = set()

    for agent_id in _collect_workflow_agent_ids(workflow, agents, departments):
        agent = agent_map.get(agent_id)
        if agent is None:
            continue
        for source in agent.tool_sources_json or []:
            dedupe_key = repr(source)
            if dedupe_key in seen:
                continue
            seen.add(dedupe_key)
            sources.append(source)
    if collector is not None:
        for source in collector.tool_sources_json or []:
            dedupe_key = repr(source)
            if dedupe_key in seen:
                continue
            seen.add(dedupe_key)
            sources.append(source)
    return sources


def _collect_workflow_mcp_sources(
    workflow: Any,
    agents: list[Any],
    departments: list[Any],
    collector: Any | None = None,
) -> list[dict[str, Any]]:
    return [
        source
        for source in _collect_workflow_tool_sources(workflow, agents, departments, collector)
        if source.get("type") == "mcp"
    ]


def _collect_workflow_api_tool_ids(
    workflow: Any,
    agents: list[Any],
    departments: list[Any],
    collector: Any | None = None,
) -> list[str]:
    api_tool_ids: list[str] = []
    for source in _collect_workflow_tool_sources(workflow, agents, departments, collector):
        if source.get("type") == "api" and source.get("api_tool_id"):
            api_tool_ids.append(source["api_tool_id"])
    return api_tool_ids


async def _collect_snapshot_api_tools(
    session,
    owner_id: str,
    api_tool_ids: list[str],
) -> list[Any]:
    snapshot: list[Any] = []
    seen: set[str] = set()
    for tool_id in api_tool_ids:
        if tool_id in seen:
            continue
        seen.add(tool_id)
        tool = await get_api_tool(session, tool_id, owner_id=owner_id)
        if tool is not None:
            snapshot.append(tool)
    return snapshot


async def _collect_snapshot_mcp_servers(
    session,
    owner_id: str,
    tool_sources: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    snapshot: list[dict[str, Any]] = []
    seen: set[str] = set()
    for source in tool_sources:
        server_id = source.get("mcp_server_id")
        if not server_id or server_id in seen:
            continue
        seen.add(server_id)
        server = await get_mcp_server(session, server_id, owner_id=owner_id)
        if server is None:
            continue
        snapshot.append(
            {
                "id": server.id,
                "name": server.name,
                "description": server.description,
                "transport_type": server.transport_type,
                "uri": server.uri,
                "command": server.command,
                "args_json": server.args_json,
                "discovered_tools_json": server.discovered_tools_json,
                "last_tested_at": server.last_tested_at,
                "last_test_success": server.last_test_success,
                "has_headers": bool(server.headers_encrypted),
                "has_env": bool(server.env_encrypted),
                "is_active": server.is_active,
            }
        )
    return snapshot


# ---------------------------------------------------------------------------
# EventEmitter 构建
# ---------------------------------------------------------------------------


def _build_event_emitter(workflow_run_id: str) -> EventEmitter:
    """创建 EventEmitter，将所有已知事件桥接到 EventBus（+ 持久化事件写 DB）。

    workflow_run_id 同时作为 EventBus channel key 和 observability_events.workflow_run_id 使用。
    """
    emitter = EventEmitter()
    # 流式事件使用进程内单调递减的临时序号（负数），客户端断线重连后不重放
    _streaming_seq: list[int] = [0]

    def _make_persistent_handler(et: str):
        async def _handler(data: dict[str, Any]) -> None:
            try:
                async with async_session_factory() as s:
                    evt = await insert_observability_event(
                        s,
                        workflow_run_id=workflow_run_id,
                        event_type=et,
                        level="info",
                        message=data.get("message"),
                        payload_json=data,
                    )
                await event_bus.publish(
                    workflow_run_id, {"seq": evt.id, "event_type": et, "data": data}
                )
            except Exception:
                logger.exception("EventEmitter: error handling persistent event %s", et)

        return _handler

    def _make_streaming_handler(et: str):
        async def _handler(data: dict[str, Any]) -> None:
            try:
                _streaming_seq[0] -= 1
                await event_bus.publish(
                    workflow_run_id, {"seq": _streaming_seq[0], "event_type": et, "data": data}
                )
            except Exception:
                logger.exception("EventEmitter: error handling streaming event %s", et)

        return _handler

    for et in _PERSISTENT_EVENTS:
        emitter.subscribe(et, _make_persistent_handler(et))
    for et in _STREAMING_ONLY_EVENTS:
        emitter.subscribe(et, _make_streaming_handler(et))

    return emitter


# ---------------------------------------------------------------------------
# Workflow 执行器入口
# ---------------------------------------------------------------------------


async def _publish_workflow_event(
    workflow_run_id: str,
    event_type: str,
    payload: dict[str, Any],
) -> None:
    """写 observability_events 并发布到 EventBus（workflow 级别事件）。"""
    try:
        async with async_session_factory() as s:
            evt = await insert_observability_event(
                s,
                workflow_run_id=workflow_run_id,
                event_type=event_type,
                level="info",
                payload_json=payload,
            )
        await event_bus.publish(
            workflow_run_id,
            {"seq": evt.id, "event_type": event_type, "data": payload},
        )
    except Exception:
        logger.exception("_publish_workflow_event: failed to publish %s", event_type)


async def execute_workflow(
    workflow_run_id: str,
    workflow_id: str,
    user_input: str,
    user_id: str,
) -> None:
    """后台执行 Workflow 的完整生命周期。

    由 API 端点通过 asyncio.create_task() 启动。
    成功/失败/取消均会更新 workflow_runs.status 并关闭 SSE 频道。
    """
    # 注册当前任务到活跃注册表
    current = asyncio.current_task()
    if current is not None:
        _active_runs[workflow_run_id] = current  # type: ignore[assignment]

    # 设置执行上下文：owner_id 供 resolve_model_config 查询全局默认模型使用
    WORKFLOW_OWNER_ID.set(user_id)

    try:
        async with async_session_factory() as session:
            # 1. 加载 Workflow
            workflow = await get_workflow(session, workflow_id, owner_id=user_id)
            if workflow is None:
                logger.error("execute_workflow: workflow %s not found", workflow_id)
                return

            # 2. 加载 WorkflowRun 记录并更新为 running
            run_rec = await get_workflow_run(session, workflow_run_id)
            if run_rec is None:
                logger.error("execute_workflow: workflow_run %s not found", workflow_run_id)
                return

            now = datetime.now(UTC)
            local_now = now.astimezone(APP_TIMEZONE)
            started_at_str = f"{local_now.year}年{local_now.month}月{local_now.day}日 {local_now.strftime('%H:%M:%S')}"
            await update_run_status(session, run_rec, status="running", started_at=now)

        # 发布 workflow.started 事件
        await _publish_workflow_event(
            workflow_run_id,
            "workflow.started",
            {"workflow_id": workflow_id, "workflow_run_id": workflow_run_id},
        )

        # 3. 加载关联资源并创建配置快照
        async with async_session_factory() as session:
            agents = await list_agents(session, owner_id=user_id)
            departments = await list_departments(session, owner_id=user_id)
            workflow = await get_workflow(session, workflow_id, owner_id=user_id)
            collector_model = (
                await get_collector(session, workflow.collector_id, owner_id=user_id)
                if workflow and workflow.collector_id
                else None
            )

        if workflow is None:
            raise RuntimeError(f"Workflow {workflow_id} disappeared after initial load")
        if workflow.collector_id and collector_model is None:
            raise RuntimeError(f"Workflow {workflow_id} 引用的 Collector {workflow.collector_id!r} 不存在")

        workflow_mcp_sources = _collect_workflow_mcp_sources(workflow, agents, departments, collector_model)
        workflow_api_tool_ids = _collect_workflow_api_tool_ids(workflow, agents, departments, collector_model)
        async with async_session_factory() as session:
            snapshot_mcp_servers = await _collect_snapshot_mcp_servers(session, user_id, workflow_mcp_sources)
            snapshot_api_tools = await _collect_snapshot_api_tools(session, user_id, workflow_api_tool_ids)

        collector_snapshot = [collector_model] if collector_model is not None else None
        collector_config = collector_config_from_model(collector_model) if collector_model is not None else None
        agent_lookup = {agent.id: agent for agent in agents}
        department_lookup = {department.id: department for department in departments}

        config_snapshot, config_hash = snapshot_workflow_config(
            workflow,
            agents,
            departments,
            collectors=collector_snapshot,
            mcp_servers=snapshot_mcp_servers,
            api_tools=snapshot_api_tools,
        )

        # 保存配置快照到 workflow_runs 记录
        async with async_session_factory() as session:
            run_rec = await get_workflow_run(session, workflow_run_id)
            if run_rec is not None:
                await update_run_status(session, run_rec, config_snapshot_json=config_snapshot)

        # 4. 解析 step configs
        step_configs = [StepConfig.model_validate(s) for s in (workflow.steps or [])]

        # 5. 构建 EventEmitter（桥接 EventBus + DB）
        event_emitter = _build_event_emitter(workflow_run_id)

        # 6. 构建 LangGraph
        compiled_graph = build_workflow_graph(step_configs, collector_id=workflow.collector_id)

        # 7. 构建 RunInfo
        run_info: RunInfo = {
            "workflow_run_id": workflow_run_id,
            "workflow_id": workflow_id,
            "status": "running",
            "user_input": user_input or "",
            "config_snapshot_hash": config_hash,
            "failure_reason": None,
            "started_at": started_at_str,
        }

        # 8. 执行 graph（使用独立 session）
        async with async_session_factory() as session:
            settings = get_settings()
            mcp_client_manager = await build_workflow_mcp_client(
                workflow_mcp_sources,
                session,
                owner_id=user_id,
                secret_key=settings.auth.secret_key,
            )
            if mcp_client_manager is None:
                final_state = await run_workflow_graph(
                    compiled_graph,
                    run_info=run_info,
                    session=session,
                    event_emitter=event_emitter,
                    collector_config=collector_config,
                    workflow_step_configs=step_configs,
                    agent_lookup=agent_lookup,
                    department_lookup=department_lookup,
                )
            else:
                final_state = await run_workflow_graph(
                    compiled_graph,
                    run_info=run_info,
                    session=session,
                    event_emitter=event_emitter,
                    mcp_client=mcp_client_manager,
                    collector_config=collector_config,
                    workflow_step_configs=step_configs,
                    agent_lookup=agent_lookup,
                    department_lookup=department_lookup,
                )

        # 9. 根据 graph 最终状态更新 DB 状态
        graph_status = final_state.get("run", {}).get("status", "completed")
        failure_reason: str | None = final_state.get("run", {}).get("failure_reason")
        ended_at = datetime.now(UTC)

        if graph_status == "failed":
            async with async_session_factory() as session:
                run_rec = await get_workflow_run(session, workflow_run_id)
                if run_rec is not None:
                    await update_run_status(
                        session, run_rec, status="failed", ended_at=ended_at, failure_reason=failure_reason
                    )
            await _publish_workflow_event(
                workflow_run_id,
                "workflow.failed",
                {"workflow_id": workflow_id, "workflow_run_id": workflow_run_id, "failure_reason": failure_reason},
            )
        else:
            # 9.5 自动归纳最终报告
            try:
                await _publish_workflow_event(
                    workflow_run_id,
                    "workflow.synthesizing",
                    {"workflow_id": workflow_id, "workflow_run_id": workflow_run_id},
                )
                async with async_session_factory() as session:
                    report = await synthesize_workflow_report(
                        final_state,
                        session=session,
                        event_emitter=event_emitter,
                        workflow_run_id=workflow_run_id,
                        custom_system_prompt=workflow.report_prompt or None,
                    )
                    if report:
                        await create_result_doc(
                            session,
                            workflow_run_id=workflow_run_id,
                            source_type="workflow",
                            source_id=workflow_id,
                            doc_type="final_result",
                            title="综合分析报告",
                            content=report,
                        )
                        logger.info("execute_workflow %s: synthesized report (%d chars)", workflow_run_id, len(report))
            except Exception:
                logger.exception("execute_workflow %s: report synthesis failed, skipping", workflow_run_id)

            async with async_session_factory() as session:
                run_rec = await get_workflow_run(session, workflow_run_id)
                if run_rec is not None:
                    # 若用户已 cancel，保留 cancelled 状态
                    if run_rec.status not in ("cancelled",):
                        await update_run_status(
                            session, run_rec, status="completed", ended_at=ended_at
                        )
            if graph_status != "cancelled":
                await _publish_workflow_event(
                    workflow_run_id,
                    "workflow.completed",
                    {"workflow_id": workflow_id, "workflow_run_id": workflow_run_id},
                )

    except asyncio.CancelledError:
        # 被取消 API 显式取消（task.cancel()）
        logger.info("execute_workflow %s: cancelled", workflow_run_id)
        try:
            async with async_session_factory() as session:
                run_rec = await get_workflow_run(session, workflow_run_id)
                if run_rec is not None and run_rec.status not in ("completed", "failed"):
                    await update_run_status(
                        session, run_rec, status="cancelled", ended_at=datetime.now(UTC)
                    )
        except Exception:
            logger.exception("execute_workflow: error marking run cancelled")
        raise  # 让 asyncio.Task 正常标记为已取消

    except Exception as exc:
        logger.exception("execute_workflow %s: unexpected error", workflow_run_id)
        try:
            async with async_session_factory() as session:
                run_rec = await get_workflow_run(session, workflow_run_id)
                if run_rec is not None and run_rec.status not in ("completed", "cancelled"):
                    await update_run_status(
                        session,
                        run_rec,
                        status="failed",
                        ended_at=datetime.now(UTC),
                        failure_reason=f"未捕获异常: {type(exc).__name__}: {exc}",
                    )
            await _publish_workflow_event(
                workflow_run_id,
                "workflow.failed",
                {"workflow_id": workflow_id, "workflow_run_id": workflow_run_id, "failure_reason": f"未捕获异常: {type(exc).__name__}: {exc}"},
            )
        except Exception:
            logger.exception("execute_workflow: error marking run failed")

    finally:
        _active_runs.pop(workflow_run_id, None)
        await event_bus.close_channel(workflow_run_id)
