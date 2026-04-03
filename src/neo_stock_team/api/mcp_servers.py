from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.config import get_settings
from neo_stock_team.db.session import get_session
from neo_stock_team.models.user import User
from neo_stock_team.repositories import mcp_server as mcp_repo
from neo_stock_team.schemas.mcp_server import (
    MCPServerCreate,
    MCPServerResponse,
    MCPServerTestResult,
    MCPServerUpdate,
    MCPToolInvokeRequest,
    MCPToolInvokeResult,
)
from neo_stock_team.tools.mcp_manager import encrypt_mcp_payload, invoke_mcp_tool, test_mcp_server_connection

router = APIRouter(prefix="/api/mcp-servers", tags=["mcp-servers"])


def _to_response(server) -> MCPServerResponse:
    return MCPServerResponse(
        id=server.id,
        name=server.name,
        description=server.description,
        transport_type=server.transport_type,
        uri=server.uri,
        command=server.command,
        args=server.args_json,
        discovered_tools=server.discovered_tools_json,
        last_tested_at=server.last_tested_at,
        last_test_success=server.last_test_success,
        has_headers=bool(server.headers_encrypted),
        has_env=bool(server.env_encrypted),
        is_active=server.is_active,
        owner_id=server.owner_id,
        created_at=server.created_at,
        updated_at=server.updated_at,
    )


@router.post("", response_model=MCPServerResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: MCPServerCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    settings = get_settings()
    data = body.model_dump(exclude={"headers", "env"})
    data["args_json"] = data.pop("args", None)
    data["headers_encrypted"] = encrypt_mcp_payload(body.headers, settings.auth.secret_key)
    data["env_encrypted"] = encrypt_mcp_payload(body.env, settings.auth.secret_key)
    server = await mcp_repo.create_mcp_server(session, owner_id=current_user.id, **data)
    return _to_response(server)


@router.get("", response_model=list[MCPServerResponse])
async def list_all(
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    servers = await mcp_repo.list_mcp_servers(session, owner_id=owner_id)
    return [_to_response(server) for server in servers]


@router.get("/{server_id}", response_model=MCPServerResponse)
async def get_one(
    server_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    server = await mcp_repo.get_mcp_server(session, server_id, owner_id=owner_id)
    if server is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="MCP 服务不存在")
    return _to_response(server)


@router.put("/{server_id}", response_model=MCPServerResponse)
async def update(
    server_id: str,
    body: MCPServerUpdate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    server = await mcp_repo.get_mcp_server(session, server_id, owner_id=owner_id)
    if server is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="MCP 服务不存在")

    settings = get_settings()
    data = body.model_dump(exclude_unset=True, exclude={"headers", "env"})
    if "args" in data:
        data["args_json"] = data.pop("args")
    if "headers" in body.model_fields_set:
        data["headers_encrypted"] = encrypt_mcp_payload(body.headers, settings.auth.secret_key)
    if "env" in body.model_fields_set:
        data["env_encrypted"] = encrypt_mcp_payload(body.env, settings.auth.secret_key)
    next_transport = data.get("transport_type", server.transport_type)
    if next_transport == "stdio":
        data.setdefault("uri", None)
        data.setdefault("headers_encrypted", None)
    else:
        data.setdefault("command", None)
        data.setdefault("args_json", None)
        data.setdefault("env_encrypted", None)
    server = await mcp_repo.update_mcp_server(session, server, **data)
    return _to_response(server)


@router.delete("/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    server_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    server = await mcp_repo.get_mcp_server(session, server_id, owner_id=owner_id)
    if server is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="MCP 服务不存在")
    referencing = await mcp_repo.find_agents_referencing_mcp_server(session, server_id)
    if referencing:
        names = [agent.name for agent in referencing[:5]]
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"该 MCP 服务被 {len(referencing)} 个 Agent 引用（{', '.join(names)}），无法删除",
        )
    await mcp_repo.delete_mcp_server(session, server)


@router.post("/{server_id}/test", response_model=MCPServerTestResult)
async def test_server(
    server_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    server = await mcp_repo.get_mcp_server(session, server_id, owner_id=owner_id)
    if server is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="MCP 服务不存在")
    settings = get_settings()
    result = await test_mcp_server_connection(server, secret_key=settings.auth.secret_key)
    update_data = {
        "last_tested_at": datetime.now(UTC),
        "last_test_success": result["success"],
    }
    if result["success"]:
        update_data["discovered_tools_json"] = result["tools"]
    await mcp_repo.update_mcp_server(session, server, **update_data)
    return MCPServerTestResult(**result)


@router.get("/{server_id}/tools", response_model=list[dict])
async def list_tools(
    server_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    server = await mcp_repo.get_mcp_server(session, server_id, owner_id=owner_id)
    if server is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="MCP 服务不存在")
    return server.discovered_tools_json or []


@router.post("/{server_id}/tools/{tool_name}/invoke", response_model=MCPToolInvokeResult)
async def invoke_tool(
    server_id: str,
    tool_name: str,
    body: MCPToolInvokeRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    server = await mcp_repo.get_mcp_server(session, server_id, owner_id=owner_id)
    if server is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="MCP 服务不存在")
    settings = get_settings()
    result = await invoke_mcp_tool(server, tool_name, body.args, secret_key=settings.auth.secret_key)
    return MCPToolInvokeResult(**result)
