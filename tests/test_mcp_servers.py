from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from neo_stock_team.models.agent import Agent


@pytest.fixture
def mcp_server_payload() -> dict:
    return {
        "name": "财报 MCP",
        "description": "抓取财报数据",
        "transport_type": "streamable_http",
        "uri": "http://localhost:3001/mcp",
        "headers": {"Authorization": "Bearer super-secret"},
        "is_active": True,
    }


@pytest.mark.asyncio
async def test_create_mcp_server_encrypts_sensitive_fields(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session,
    mcp_server_payload: dict,
):
    from neo_stock_team.models.mcp_server import MCPServer

    resp = await client.post("/api/mcp-servers", json=mcp_server_payload, headers=auth_headers)
    assert resp.status_code == 201

    data = resp.json()
    assert data["name"] == "财报 MCP"
    assert data["transport_type"] == "streamable_http"
    assert data["has_headers"] is True
    assert data["has_env"] is False
    assert "headers" not in data
    assert "env" not in data

    record = await db_session.scalar(select(MCPServer).where(MCPServer.id == data["id"]))
    assert record is not None
    assert record.headers_encrypted is not None
    assert "super-secret" not in record.headers_encrypted


@pytest.mark.asyncio
async def test_update_mcp_server_keeps_existing_headers_when_omitted(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session,
    mcp_server_payload: dict,
):
    from neo_stock_team.models.mcp_server import MCPServer

    create_resp = await client.post("/api/mcp-servers", json=mcp_server_payload, headers=auth_headers)
    server_id = create_resp.json()["id"]

    before = await db_session.scalar(select(MCPServer).where(MCPServer.id == server_id))
    assert before is not None
    before_headers = before.headers_encrypted

    update_resp = await client.put(
        f"/api/mcp-servers/{server_id}",
        json={"name": "更新后的 MCP"},
        headers=auth_headers,
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["name"] == "更新后的 MCP"
    assert update_resp.json()["has_headers"] is True

    after = await db_session.scalar(select(MCPServer).where(MCPServer.id == server_id))
    assert after is not None
    assert after.headers_encrypted == before_headers


@pytest.mark.asyncio
async def test_delete_mcp_server_rejected_when_agent_references_it(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session,
    mcp_server_payload: dict,
):
    server_resp = await client.post("/api/mcp-servers", json=mcp_server_payload, headers=auth_headers)
    server_id = server_resp.json()["id"]

    me_resp = await client.get("/api/auth/me", headers=auth_headers)
    owner_id = me_resp.json()["id"]

    agent = Agent(
        name="引用 MCP 的助手",
        system_prompt="test",
        owner_id=owner_id,
        tool_sources_json=[{"type": "mcp", "mcp_server_id": server_id, "tools": None}],
    )
    db_session.add(agent)
    await db_session.commit()

    resp = await client.delete(f"/api/mcp-servers/{server_id}", headers=auth_headers)
    assert resp.status_code == 409
    assert "引用" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_test_mcp_server_updates_discovered_tools(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session,
    mcp_server_payload: dict,
    monkeypatch: pytest.MonkeyPatch,
):
    from neo_stock_team.models.mcp_server import MCPServer

    async def fake_test_mcp_server(*args, **kwargs):
        return {
            "success": True,
            "tools": [
                {
                    "name": "get_report",
                    "description": "获取财报",
                    "input_schema": {"type": "object"},
                }
            ],
            "error_message": None,
        }

    monkeypatch.setattr("neo_stock_team.api.mcp_servers.test_mcp_server_connection", fake_test_mcp_server)

    create_resp = await client.post("/api/mcp-servers", json=mcp_server_payload, headers=auth_headers)
    server_id = create_resp.json()["id"]

    resp = await client.post(f"/api/mcp-servers/{server_id}/test", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["success"] is True
    assert resp.json()["tools"][0]["name"] == "get_report"

    record = await db_session.scalar(select(MCPServer).where(MCPServer.id == server_id))
    assert record is not None
    assert record.last_test_success is True
    assert record.discovered_tools_json == [
        {
            "name": "get_report",
            "description": "获取财报",
            "input_schema": {"type": "object"},
        }
    ]


@pytest.mark.asyncio
async def test_test_mcp_server_failure_keeps_previous_discovered_tools(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session,
    mcp_server_payload: dict,
    monkeypatch: pytest.MonkeyPatch,
):
    from neo_stock_team.models.mcp_server import MCPServer

    async def fake_test_mcp_server(*args, **kwargs):
        return {
            "success": False,
            "tools": [],
            "error_message": "connection failed",
        }

    monkeypatch.setattr("neo_stock_team.api.mcp_servers.test_mcp_server_connection", fake_test_mcp_server)

    create_resp = await client.post("/api/mcp-servers", json=mcp_server_payload, headers=auth_headers)
    server_id = create_resp.json()["id"]

    record = await db_session.scalar(select(MCPServer).where(MCPServer.id == server_id))
    assert record is not None
    record.discovered_tools_json = [
        {
            "name": "old_tool",
            "description": "旧工具",
            "input_schema": {"type": "object"},
        }
    ]
    await db_session.commit()

    resp = await client.post(f"/api/mcp-servers/{server_id}/test", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["success"] is False

    refreshed = await db_session.scalar(select(MCPServer).where(MCPServer.id == server_id))
    assert refreshed is not None
    assert refreshed.last_test_success is False
    assert refreshed.discovered_tools_json == [
        {
            "name": "old_tool",
            "description": "旧工具",
            "input_schema": {"type": "object"},
        }
    ]


@pytest.mark.asyncio
async def test_invoke_mcp_tool_endpoint(
    client: AsyncClient,
    auth_headers: dict[str, str],
    mcp_server_payload: dict,
    monkeypatch: pytest.MonkeyPatch,
):
    async def fake_invoke_tool(*args, **kwargs):
        return {
            "success": True,
            "duration_ms": 12,
            "result": {"ok": True},
            "error_message": None,
        }

    monkeypatch.setattr("neo_stock_team.api.mcp_servers.invoke_mcp_tool", fake_invoke_tool)

    create_resp = await client.post("/api/mcp-servers", json=mcp_server_payload, headers=auth_headers)
    server_id = create_resp.json()["id"]

    resp = await client.post(
        f"/api/mcp-servers/{server_id}/tools/get_report/invoke",
        json={"args": {"symbol": "600519"}},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["success"] is True
    assert resp.json()["result"] == {"ok": True}
