from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.collector import Collector


async def list_collectors(session: AsyncSession, owner_id: str | None = None) -> list[Collector]:
    stmt = select(Collector).order_by(Collector.created_at.desc())
    if owner_id is not None:
        stmt = stmt.where(Collector.owner_id == owner_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_collector(session: AsyncSession, collector_id: str, owner_id: str | None = None) -> Collector | None:
    stmt = select(Collector).where(Collector.id == collector_id)
    if owner_id is not None:
        stmt = stmt.where(Collector.owner_id == owner_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def create_collector(session: AsyncSession, *, owner_id: str, **kwargs) -> Collector:
    collector = Collector(owner_id=owner_id, **kwargs)
    session.add(collector)
    await session.commit()
    await session.refresh(collector)
    return collector


async def update_collector(session: AsyncSession, collector: Collector, **kwargs) -> Collector:
    for key, value in kwargs.items():
        setattr(collector, key, value)
    await session.commit()
    await session.refresh(collector)
    return collector


async def delete_collector(session: AsyncSession, collector: Collector) -> None:
    await session.delete(collector)
    await session.commit()
