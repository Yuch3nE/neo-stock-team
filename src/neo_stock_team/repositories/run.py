from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.run import StepRun, WorkflowRun


async def create_workflow_run(session: AsyncSession, **kwargs) -> WorkflowRun:
    run = WorkflowRun(**kwargs)
    session.add(run)
    await session.commit()
    await session.refresh(run)
    return run


async def get_workflow_run(session: AsyncSession, workflow_run_id: str) -> WorkflowRun | None:
    """按 workflow_run_id 查询单条运行记录。"""
    return await session.get(WorkflowRun, workflow_run_id)


async def list_workflow_runs(
    session: AsyncSession, user_id: str | None = None, offset: int = 0, limit: int = 20
) -> list[WorkflowRun]:
    stmt = select(WorkflowRun).order_by(WorkflowRun.created_at.desc()).offset(offset).limit(limit)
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


async def list_step_runs(session: AsyncSession, workflow_run_id: str) -> list[StepRun]:
    stmt = select(StepRun).where(StepRun.workflow_run_id == workflow_run_id).order_by(StepRun.created_at.asc())
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def list_interrupted_runs(session: AsyncSession) -> list[WorkflowRun]:
    """查询处于 running 或 pending 状态的运行（服务重启恢复用）。"""
    stmt = select(WorkflowRun).where(WorkflowRun.status.in_(["running", "pending"]))
    result = await session.execute(stmt)
    return list(result.scalars().all())
