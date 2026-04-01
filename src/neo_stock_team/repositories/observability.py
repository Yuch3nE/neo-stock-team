from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.observability import ObservabilityEvent


async def insert_observability_event(session: AsyncSession, **kwargs) -> ObservabilityEvent:
    """写入一条可观测性事件并返回含自增 id（seq）的记录。"""
    event = ObservabilityEvent(**kwargs)
    session.add(event)
    await session.commit()
    await session.refresh(event)
    return event


async def list_events_after_seq(
    session: AsyncSession,
    workflow_run_id: str,
    after_seq: int,
) -> list[ObservabilityEvent]:
    """返回 seq > after_seq 的历史事件，按 seq 升序排列。用于 SSE 断线重连回放。"""
    stmt = (
        select(ObservabilityEvent)
        .where(
            ObservabilityEvent.workflow_run_id == workflow_run_id,
            ObservabilityEvent.id > after_seq,
        )
        .order_by(ObservabilityEvent.id.asc())
    )
    result = await session.execute(stmt)
    return list(result.scalars().all())
