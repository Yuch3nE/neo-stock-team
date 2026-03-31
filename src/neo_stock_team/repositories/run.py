from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.run import StepRun, WorkflowRun


async def create_workflow_run(session: AsyncSession, **kwargs) -> WorkflowRun:
    run = WorkflowRun(**kwargs)
    session.add(run)
    await session.commit()
    await session.refresh(run)
    return run


async def get_workflow_run(session: AsyncSession, run_id: str) -> WorkflowRun | None:
    return await session.get(WorkflowRun, run_id)


async def list_workflow_runs(session: AsyncSession, user_id: str | None = None) -> list[WorkflowRun]:
    stmt = select(WorkflowRun).order_by(WorkflowRun.created_at.desc())
    if user_id is not None:
        stmt = stmt.where(WorkflowRun.user_id == user_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def update_run_status(session: AsyncSession, run: WorkflowRun, **kwargs) -> WorkflowRun:
    for key, value in kwargs.items():
        if value is not None:
            setattr(run, key, value)
    await session.commit()
    await session.refresh(run)
    return run


async def create_step_run(session: AsyncSession, **kwargs) -> StepRun:
    step = StepRun(**kwargs)
    session.add(step)
    await session.commit()
    await session.refresh(step)
    return step


async def update_step_run(session: AsyncSession, step: StepRun, **kwargs) -> StepRun:
    for key, value in kwargs.items():
        if value is not None:
            setattr(step, key, value)
    await session.commit()
    await session.refresh(step)
    return step
