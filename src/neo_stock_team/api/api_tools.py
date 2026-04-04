from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.models.user import User
from neo_stock_team.repositories import api_tool as api_tool_repo
from neo_stock_team.schemas.api_tool import (
    APIToolCreate,
    APIToolResponse,
    APIToolTestRequest,
    APIToolTestResult,
    APIToolUpdate,
)
from neo_stock_team.tools.api_wrapper import test_api_tool

router = APIRouter(prefix="/api/api-tools", tags=["api-tools"])


def _to_response(tool) -> APIToolResponse:
    return APIToolResponse(
        id=tool.id,
        name=tool.name,
        description=tool.description,
        method=tool.method,
        url=tool.url,
        headers=tool.headers,
        query_params=tool.query_params,
        body_template=tool.body_template,
        params_schema=tool.params_schema,
        response_extract=tool.response_extract,
        auth_type=tool.auth_type or "none",
        auth_config=tool.auth_config,
        timeout_seconds=tool.timeout_seconds,
        is_data_source=tool.is_data_source,
        data_type=tool.data_type,
        last_tested_at=tool.last_tested_at,
        last_test_success=tool.last_test_success,
        is_active=tool.is_active,
        owner_id=tool.owner_id,
        created_at=tool.created_at,
        updated_at=tool.updated_at,
    )


def _validate_next_state(current_tool, data: dict) -> None:
    next_method = data.get("method", current_tool.method)
    next_body_template = data.get("body_template", current_tool.body_template)
    next_auth_type = data.get("auth_type", current_tool.auth_type or "none")
    next_auth_config = data.get("auth_config", current_tool.auth_config)
    next_is_data_source = data.get("is_data_source", current_tool.is_data_source)
    next_data_type = data.get("data_type", current_tool.data_type)

    if next_method in {"GET", "DELETE"} and next_body_template:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="GET/DELETE 方法不能携带 body_template",
        )
    if next_auth_type != "none" and not next_auth_config:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="启用认证时必须提供 auth_config",
        )
    if next_is_data_source and next_data_type is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="is_data_source=true 时必须提供 data_type",
        )
    if not next_is_data_source and next_data_type is not None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="is_data_source=false 时不能提供 data_type",
        )


@router.post("", response_model=APIToolResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: APIToolCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    tool = await api_tool_repo.create_api_tool(
        session,
        owner_id=current_user.id,
        **body.model_dump(),
    )
    return _to_response(tool)


@router.get("", response_model=list[APIToolResponse])
async def list_all(
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    tools = await api_tool_repo.list_api_tools(session, owner_id=owner_id)
    return [_to_response(tool) for tool in tools]


@router.get("/{tool_id}", response_model=APIToolResponse)
async def get_one(
    tool_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    tool = await api_tool_repo.get_api_tool(session, tool_id, owner_id=owner_id)
    if tool is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API 工具不存在")
    return _to_response(tool)


@router.put("/{tool_id}", response_model=APIToolResponse)
async def update(
    tool_id: str,
    body: APIToolUpdate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    tool = await api_tool_repo.get_api_tool(session, tool_id, owner_id=owner_id)
    if tool is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API 工具不存在")

    data = body.model_dump(exclude_unset=True)
    if data.get("auth_type") == "none":
        data["auth_config"] = None
    if data.get("is_data_source") is False:
        data["data_type"] = None
    _validate_next_state(tool, data)
    tool = await api_tool_repo.update_api_tool(session, tool, **data)
    return _to_response(tool)


@router.delete("/{tool_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    tool_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    tool = await api_tool_repo.get_api_tool(session, tool_id, owner_id=owner_id)
    if tool is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API 工具不存在")
    referencing = await api_tool_repo.find_agents_referencing_api_tool(session, tool_id)
    if referencing:
        names = [agent.name for agent in referencing[:5]]
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"该 API 工具被 {len(referencing)} 个 Agent 引用（{', '.join(names)}），无法删除",
        )
    await api_tool_repo.delete_api_tool(session, tool)


@router.post("/{tool_id}/test", response_model=APIToolTestResult)
async def run_test(
    tool_id: str,
    body: APIToolTestRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    tool = await api_tool_repo.get_api_tool(session, tool_id, owner_id=owner_id)
    if tool is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API 工具不存在")

    result = await test_api_tool(tool, body.args)
    await api_tool_repo.update_api_tool(
        session,
        tool,
        last_tested_at=datetime.now(UTC),
        last_test_success=result["success"],
    )
    return APIToolTestResult(**result)
