from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.engine.collector import inject_collector_step
from neo_stock_team.engine.topology import parse_topology, validate_dag
from neo_stock_team.models.user import User
from neo_stock_team.repositories import collector as collector_repo
from neo_stock_team.repositories import workflow as wf_repo
from neo_stock_team.schemas.workflow import StepConfig, WorkflowCreate, WorkflowResponse, WorkflowUpdate

router = APIRouter(prefix="/api/workflows", tags=["workflows"])


async def _validate_collector_binding(
    session: AsyncSession,
    *,
    collector_id: str | None,
    current_user: User,
) -> None:
    if collector_id is None:
        return
    owner_id = None if current_user.role == "admin" else current_user.id
    collector = await collector_repo.get_collector(session, collector_id, owner_id=owner_id)
    if collector is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="collector_id 引用的 Collector 不存在",
        )


def _reject_runtime_only_collector_steps(steps: list[StepConfig]) -> None:
    for step in steps:
        if step.collector is not None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="workflow steps 不支持显式 collector 节点，请使用 workflow.collector_id 挂载",
            )


@router.post("", response_model=WorkflowResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: WorkflowCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    _reject_runtime_only_collector_steps(body.steps)
    await _validate_collector_binding(session, collector_id=body.collector_id, current_user=current_user)
    data = body.model_dump()
    # 序列化 steps 中的 Pydantic 模型为 dict
    data["steps"] = [s.model_dump() for s in body.steps]
    return await wf_repo.create_workflow(session, owner_id=current_user.id, **data)


@router.get("", response_model=list[WorkflowResponse])
async def list_all(
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    return await wf_repo.list_workflows(session, owner_id=owner_id)


@router.get("/{workflow_id}", response_model=WorkflowResponse)
async def get_one(
    workflow_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    wf = await wf_repo.get_workflow(session, workflow_id, owner_id=owner_id)
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow 不存在")
    return wf


@router.put("/{workflow_id}", response_model=WorkflowResponse)
async def update(
    workflow_id: str,
    body: WorkflowUpdate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    wf = await wf_repo.get_workflow(session, workflow_id, owner_id=owner_id)
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow 不存在")
    if body.steps is not None:
        _reject_runtime_only_collector_steps(body.steps)
    data = body.model_dump(exclude_unset=True)
    if "collector_id" in data:
        await _validate_collector_binding(session, collector_id=body.collector_id, current_user=current_user)
    if body.steps is not None:
        data["steps"] = [s.model_dump() for s in body.steps]
    return await wf_repo.update_workflow(session, wf, **data)


@router.delete("/{workflow_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    workflow_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    wf = await wf_repo.get_workflow(session, workflow_id, owner_id=owner_id)
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow 不存在")
    await wf_repo.delete_workflow(session, wf)


@router.get("/{workflow_id}/topology")
async def get_topology(
    workflow_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """返回 Workflow 的 DAG 拓扑结构（依赖关系 + 拓扑排序）。"""
    owner_id = None if current_user.role == "admin" else current_user.id
    wf = await wf_repo.get_workflow(session, workflow_id, owner_id=owner_id)
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow 不存在")

    step_configs = [StepConfig.model_validate(s) for s in (wf.steps or [])]
    runtime_steps = inject_collector_step(step_configs, wf.collector_id)
    try:
        topology = parse_topology(runtime_steps)
        validate_dag(topology)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(e)) from e

    return {
        "steps": topology["steps"],
        "dependencies": topology["dependencies"],
    }
