"""SSE 流式端点。

实现"先注册、再回放、去重"三步方案，保证断线重连不丢事件。
设计文档 §14.2, §14.3, M6.7。
"""

from __future__ import annotations

import json
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.engine.events import event_bus
from neo_stock_team.models.user import User
from neo_stock_team.repositories.observability import list_events_after_seq
from neo_stock_team.repositories.run import get_workflow_run

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/workflows", tags=["streams"])


def _format_sse(seq: int, event_type: str, data: dict) -> str:
    """将事件格式化为 SSE 文本帧。"""
    payload = json.dumps(data, ensure_ascii=False, default=str)
    return f"id: {seq}\nevent: {event_type}\ndata: {payload}\n\n"


@router.get("/runs/{workflow_run_id}/stream")
async def stream_run(
    workflow_run_id: str,
    last_seq: int = Query(default=0, ge=0, description="客户端已收到的最大 seq，用于断线重连"),
    last_event_id: str | None = Header(default=None, alias="Last-Event-ID"),
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> StreamingResponse:
    """订阅 Workflow 运行事件流（SSE）。

    三步方案（设计文档 §14.2）：
    1. 先注册 EventBus 队列（立即开始缓冲实时事件）
    2. 从 DB 回放 seq > last_seq 的历史事件
    3. drain 缓冲区 + 持续消费实时事件

    每条 SSE 携带 id: <seq>，客户端重连时传入 last_seq 或 Last-Event-ID 实现无丢失续传。
    高频流式事件（seq 为负数）断线重连后不重放（设计预期）。

    NOTE: session 通过 Depends(get_session) 注入，其生命周期伴随整个 StreamingResponse，
    一个长时间运行的 Workflow 会持有一个 DB 连接。M14 引入 Redis Pub/Sub 后可改为每次
    DB 操作独立 session（届时 get_session 依赖可移除）。
    """
    run = await get_workflow_run(session, workflow_run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="运行记录不存在")
    if current_user.role != "admin" and run.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权访问")

    # 步骤 1：注册队列，必须在回放历史之前完成，保证回放期间新事件不丢失
    queue = event_bus.register(workflow_run_id)
    resume_seq = last_seq
    if last_event_id and last_event_id.isdigit():
        resume_seq = max(resume_seq, int(last_event_id))

    async def _event_generator():
        try:
            # 步骤 2：回放历史（seq > last_seq 的持久化事件）
            history = await list_events_after_seq(session, workflow_run_id, resume_seq)
            for evt in history:
                payload = evt.payload_json or {}
                yield _format_sse(evt.id, evt.event_type, payload)

            # 若运行已处于终态，无需等待实时事件，直接结束流
            refreshed_run = await get_workflow_run(session, workflow_run_id)
            if refreshed_run and refreshed_run.status in (
                "completed",
                "failed",
                "cancelled",
                "interrupted",
            ):
                return

            # 步骤 3：drain 实时队列 + 继续消费
            async for event in event_bus.consume(queue):
                seq = event.get("seq", 0)
                event_type = event.get("event_type", "unknown")
                data = event.get("data", {})
                yield _format_sse(seq, event_type, data)

        except Exception:
            logger.exception("SSE stream error for run %s", workflow_run_id)
        finally:
            event_bus.unregister(workflow_run_id, queue)

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",  # 禁用 Nginx 缓冲
            "Connection": "keep-alive",
        },
    )
