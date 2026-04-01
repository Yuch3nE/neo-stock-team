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

from neo_stock_team.db.session import async_session_factory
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
from neo_stock_team.engine.state import RunInfo
from neo_stock_team.repositories.agent import list_agents
from neo_stock_team.repositories.department import list_departments
from neo_stock_team.repositories.observability import insert_observability_event
from neo_stock_team.repositories.run import get_workflow_run, update_run_status
from neo_stock_team.repositories.workflow import get_workflow
from neo_stock_team.schemas.workflow import StepConfig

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

    try:
        async with async_session_factory() as session:
            # 1. 加载 Workflow
            workflow = await get_workflow(session, workflow_id)
            if workflow is None:
                logger.error("execute_workflow: workflow %s not found", workflow_id)
                return

            # 2. 加载 WorkflowRun 记录并更新为 running
            run_rec = await get_workflow_run(session, workflow_run_id)
            if run_rec is None:
                logger.error("execute_workflow: workflow_run %s not found", workflow_run_id)
                return

            now = datetime.now(UTC)
            await update_run_status(session, run_rec, status="running", started_at=now)

        # 发布 workflow.started 事件
        await _publish_workflow_event(
            workflow_run_id,
            "workflow.started",
            {"workflow_id": workflow_id, "workflow_run_id": workflow_run_id},
        )

        # 3. 加载关联资源并创建配置快照
        async with async_session_factory() as session:
            agents = await list_agents(session)
            departments = await list_departments(session)
            workflow = await get_workflow(session, workflow_id)

        if workflow is None:
            raise RuntimeError(f"Workflow {workflow_id} disappeared after initial load")

        config_snapshot, config_hash = snapshot_workflow_config(workflow, agents, departments)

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
        compiled_graph = build_workflow_graph(step_configs)

        # 7. 构建 RunInfo
        run_info: RunInfo = {
            "workflow_run_id": workflow_run_id,
            "workflow_id": workflow_id,
            "status": "running",
            "user_input": user_input or "",
            "config_snapshot_hash": config_hash,
            "failure_reason": None,
        }

        # 8. 执行 graph（使用独立 session）
        async with async_session_factory() as session:
            final_state = await run_workflow_graph(
                compiled_graph,
                run_info=run_info,
                session=session,
                event_emitter=event_emitter,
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
                {"workflow_id": workflow_id, "workflow_run_id": workflow_run_id},
            )
        else:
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

    except Exception:
        logger.exception("execute_workflow %s: unexpected error", workflow_run_id)
        try:
            async with async_session_factory() as session:
                run_rec = await get_workflow_run(session, workflow_run_id)
                if run_rec is not None and run_rec.status not in ("completed", "cancelled"):
                    await update_run_status(
                        session, run_rec, status="failed", ended_at=datetime.now(UTC)
                    )
            await _publish_workflow_event(
                workflow_run_id,
                "workflow.failed",
                {"workflow_id": workflow_id, "workflow_run_id": workflow_run_id},
            )
        except Exception:
            logger.exception("execute_workflow: error marking run failed")

    finally:
        _active_runs.pop(workflow_run_id, None)
        await event_bus.close_channel(workflow_run_id)
