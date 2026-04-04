from datetime import UTC, datetime
from types import SimpleNamespace

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.models.user import User
from neo_stock_team.repositories import api_tool as api_tool_repo
from neo_stock_team.schemas.api_tool import (
    APIToolCreate,
    APIToolDraftTestRequest,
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
        request_content_type=tool.request_content_type,
        input_params=tool.input_params or [],
        output_params=tool.output_params or [],
        examples=tool.examples or [],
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
    try:
        APIToolCreate(
            name=data.get("name", current_tool.name),
            description=data.get("description", current_tool.description),
            method=data.get("method", current_tool.method),
            url=data.get("url", current_tool.url),
            request_content_type=data.get(
                "request_content_type",
                current_tool.request_content_type,
            ),
            input_params=data.get("input_params", current_tool.input_params or []),
            output_params=data.get("output_params", current_tool.output_params or []),
            examples=data.get("examples", current_tool.examples or []),
            auth_type=data.get("auth_type", current_tool.auth_type or "none"),
            auth_config=data.get("auth_config", current_tool.auth_config),
            timeout_seconds=data.get("timeout_seconds", current_tool.timeout_seconds),
            is_data_source=data.get("is_data_source", current_tool.is_data_source),
            data_type=data.get("data_type", current_tool.data_type),
            is_active=data.get("is_active", current_tool.is_active),
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


def _build_runtime_tool(data: APIToolCreate | dict) -> SimpleNamespace:
    payload = data.model_dump() if isinstance(data, APIToolCreate) else data
    return SimpleNamespace(
        name=payload["name"],
        description=payload["description"],
        method=payload["method"],
        url=payload["url"],
        input_params=payload.get("input_params") or [],
        auth_type=payload.get("auth_type") or "none",
        auth_config=payload.get("auth_config"),
        timeout_seconds=payload.get("timeout_seconds", 30),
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


@router.post("/test-draft", response_model=APIToolTestResult)
async def run_draft_test(
    body: APIToolDraftTestRequest,
    current_user: User = Depends(get_current_user),
):
    _ = current_user
    draft_tool = _build_runtime_tool(body.tool)
    result = await test_api_tool(draft_tool, body.args)
    return APIToolTestResult(**result)
