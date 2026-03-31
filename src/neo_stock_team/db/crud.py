from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.agent import Agent
from neo_stock_team.models.department import Department
from neo_stock_team.models.observability import ResultDoc, StepRun, WorkflowRun
from neo_stock_team.models.workflow import Workflow

# --- Generic helpers ---

async def _get_by_id(session: AsyncSession, model: type, id: str):
    return await session.get(model, id)


async def _get_all(session: AsyncSession, model: type, limit: int = 100, offset: int = 0):
    result = await session.execute(select(model).limit(limit).offset(offset))
    return result.scalars().all()


async def _create(session: AsyncSession, model: type, **kwargs):
    obj = model(**kwargs)
    session.add(obj)
    await session.commit()
    await session.refresh(obj)
    return obj


async def _update(session: AsyncSession, obj, **kwargs):
    for key, value in kwargs.items():
        if value is not None:
            setattr(obj, key, value)
    await session.commit()
    await session.refresh(obj)
    return obj


async def _delete(session: AsyncSession, obj):
    await session.delete(obj)
    await session.commit()


# --- Agent ---

async def get_agent(session: AsyncSession, agent_id: str) -> Agent | None:
    return await _get_by_id(session, Agent, agent_id)


async def list_agents(session: AsyncSession, limit: int = 100, offset: int = 0) -> list[Agent]:
    return await _get_all(session, Agent, limit, offset)


async def create_agent(session: AsyncSession, **kwargs) -> Agent:
    return await _create(session, Agent, **kwargs)


async def update_agent(session: AsyncSession, agent: Agent, **kwargs) -> Agent:
    return await _update(session, agent, **kwargs)


async def delete_agent(session: AsyncSession, agent: Agent):
    await _delete(session, agent)


# --- Department ---

async def get_department(session: AsyncSession, dept_id: str) -> Department | None:
    return await _get_by_id(session, Department, dept_id)


async def list_departments(session: AsyncSession, limit: int = 100, offset: int = 0) -> list[Department]:
    return await _get_all(session, Department, limit, offset)


async def create_department(session: AsyncSession, **kwargs) -> Department:
    return await _create(session, Department, **kwargs)


async def update_department(session: AsyncSession, dept: Department, **kwargs) -> Department:
    return await _update(session, dept, **kwargs)


async def delete_department(session: AsyncSession, dept: Department):
    await _delete(session, dept)


# --- Workflow ---

async def get_workflow(session: AsyncSession, wf_id: str) -> Workflow | None:
    return await _get_by_id(session, Workflow, wf_id)


async def list_workflows(session: AsyncSession, limit: int = 100, offset: int = 0) -> list[Workflow]:
    return await _get_all(session, Workflow, limit, offset)


async def create_workflow(session: AsyncSession, **kwargs) -> Workflow:
    return await _create(session, Workflow, **kwargs)


async def update_workflow(session: AsyncSession, wf: Workflow, **kwargs) -> Workflow:
    return await _update(session, wf, **kwargs)


async def delete_workflow(session: AsyncSession, wf: Workflow):
    await _delete(session, wf)


# --- WorkflowRun ---

async def get_workflow_run(session: AsyncSession, run_id: str) -> WorkflowRun | None:
    return await _get_by_id(session, WorkflowRun, run_id)


async def list_workflow_runs(
    session: AsyncSession, workflow_id: str | None = None, limit: int = 50, offset: int = 0
) -> list[WorkflowRun]:
    stmt = select(WorkflowRun).order_by(WorkflowRun.created_at.desc()).limit(limit).offset(offset)
    if workflow_id:
        stmt = stmt.where(WorkflowRun.workflow_id == workflow_id)
    result = await session.execute(stmt)
    return result.scalars().all()


async def create_workflow_run(session: AsyncSession, **kwargs) -> WorkflowRun:
    return await _create(session, WorkflowRun, **kwargs)


# --- StepRun ---

async def list_step_runs(session: AsyncSession, workflow_run_id: str) -> list[StepRun]:
    result = await session.execute(
        select(StepRun).where(StepRun.workflow_run_id == workflow_run_id).order_by(StepRun.created_at)
    )
    return result.scalars().all()


async def create_step_run(session: AsyncSession, **kwargs) -> StepRun:
    return await _create(session, StepRun, **kwargs)


# --- ResultDoc ---

async def get_result_doc(session: AsyncSession, doc_id: str) -> ResultDoc | None:
    return await _get_by_id(session, ResultDoc, doc_id)


async def list_result_docs(session: AsyncSession, owner_type: str, owner_id: str) -> list[ResultDoc]:
    result = await session.execute(
        select(ResultDoc)
        .where(ResultDoc.owner_type == owner_type, ResultDoc.owner_id == owner_id)
        .order_by(ResultDoc.created_at)
    )
    return result.scalars().all()


async def create_result_doc(session: AsyncSession, **kwargs) -> ResultDoc:
    return await _create(session, ResultDoc, **kwargs)
