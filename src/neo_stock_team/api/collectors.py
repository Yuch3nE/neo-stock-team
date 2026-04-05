from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.models.user import User
from neo_stock_team.repositories import collector as collector_repo
from neo_stock_team.repositories import workflow as workflow_repo
from neo_stock_team.schemas.collector import CollectorCreate, CollectorResponse, CollectorUpdate
from neo_stock_team.schemas.common import ToolSource

router = APIRouter(prefix="/api/collectors", tags=["collectors"])


def _serialize_tool_sources(tool_sources: list[ToolSource] | None) -> list[dict] | None:
    if tool_sources is None:
        return None
    return [tool_source.model_dump() for tool_source in tool_sources]


def _validate_exclusive_subset(
    *,
    tool_sources: list[dict] | None,
    exclusive_tool_sources: list[dict] | None,
) -> None:
    allowed = tool_sources or []
    exclusive = exclusive_tool_sources or []
    allowed_set = {repr(item) for item in allowed}
    for item in exclusive:
        if repr(item) not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="exclusive_tool_sources_json 必须是 tool_sources_json 的子集",
            )


@router.post("", response_model=CollectorResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: CollectorCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    data = body.model_dump()
    if body.model_config_json is not None:
        data["model_config_json"] = body.model_config_json.model_dump()
    data["tool_sources_json"] = _serialize_tool_sources(body.tool_sources_json)
    data["exclusive_tool_sources_json"] = _serialize_tool_sources(body.exclusive_tool_sources_json)
    _validate_exclusive_subset(
        tool_sources=data["tool_sources_json"],
        exclusive_tool_sources=data["exclusive_tool_sources_json"],
    )
    return await collector_repo.create_collector(session, owner_id=current_user.id, **data)


@router.get("", response_model=list[CollectorResponse])
async def list_all(
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    return await collector_repo.list_collectors(session, owner_id=owner_id)


@router.get("/{collector_id}", response_model=CollectorResponse)
async def get_one(
    collector_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    collector = await collector_repo.get_collector(session, collector_id, owner_id=owner_id)
    if collector is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Collector 不存在")
    return collector


@router.put("/{collector_id}", response_model=CollectorResponse)
async def update(
    collector_id: str,
    body: CollectorUpdate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    collector = await collector_repo.get_collector(session, collector_id, owner_id=owner_id)
    if collector is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Collector 不存在")

    data = body.model_dump(exclude_unset=True)
    if "model_config_json" in data and body.model_config_json is not None:
        data["model_config_json"] = body.model_config_json.model_dump()
    if "tool_sources_json" in data:
        data["tool_sources_json"] = _serialize_tool_sources(body.tool_sources_json)
    if "exclusive_tool_sources_json" in data:
        data["exclusive_tool_sources_json"] = _serialize_tool_sources(body.exclusive_tool_sources_json)

    merged_tool_sources = data.get("tool_sources_json", collector.tool_sources_json)
    merged_exclusive = data.get("exclusive_tool_sources_json", collector.exclusive_tool_sources_json)
    _validate_exclusive_subset(tool_sources=merged_tool_sources, exclusive_tool_sources=merged_exclusive)

    return await collector_repo.update_collector(session, collector, **data)


@router.delete("/{collector_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    collector_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    collector = await collector_repo.get_collector(session, collector_id, owner_id=owner_id)
    if collector is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Collector 不存在")
    if await workflow_repo.exists_workflow_for_collector(session, collector_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Collector 已被 Workflow 引用，无法删除")
    await collector_repo.delete_collector(session, collector)
