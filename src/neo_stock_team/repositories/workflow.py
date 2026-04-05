from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.workflow import Workflow


async def list_workflows(session: AsyncSession, owner_id: str | None = None) -> list[Workflow]:
    stmt = select(Workflow).order_by(Workflow.created_at.desc())
    if owner_id is not None:
        stmt = stmt.where(Workflow.owner_id == owner_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_workflow(session: AsyncSession, workflow_id: str, owner_id: str | None = None) -> Workflow | None:
    stmt = select(Workflow).where(Workflow.id == workflow_id)
    if owner_id is not None:
        stmt = stmt.where(Workflow.owner_id == owner_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def create_workflow(session: AsyncSession, *, owner_id: str, **kwargs) -> Workflow:
    wf = Workflow(owner_id=owner_id, **kwargs)
    session.add(wf)
    await session.commit()
    await session.refresh(wf)
    return wf


async def update_workflow(session: AsyncSession, wf: Workflow, **kwargs) -> Workflow:
    for key, value in kwargs.items():
        setattr(wf, key, value)
    await session.commit()
    await session.refresh(wf)
    return wf


async def delete_workflow(session: AsyncSession, wf: Workflow) -> None:
    await session.delete(wf)
    await session.commit()


async def exists_workflow_for_collector(session: AsyncSession, collector_id: str) -> bool:
    stmt = select(Workflow.id).where(Workflow.collector_id == collector_id).limit(1)
    result = await session.execute(stmt)
    return result.scalar_one_or_none() is not None
