from __future__ import annotations

from contextlib import asynccontextmanager

import pytest

from neo_stock_team.models.mcp_server import MCPServer
from neo_stock_team.tools import mcp_manager
from neo_stock_team.utils.crypto import encrypt_api_key

SECRET = "test-only-insecure-do-not-use-in-production"


class _FakeTool:
    def __init__(self, name: str):
        self.name = name
        self.description = "desc"

    async def ainvoke(self, args):
        return {"echo": args}


class _FakeSession:
    async def initialize(self):
        return None


class _FakeMultiServerMCPClient:
    def __init__(self, *args, **kwargs):
        self.tools = [_FakeTool("get_report")]

    async def __aenter__(self):
        raise AssertionError("不应使用 async with client")

    async def get_tools(self, *, server_name=None):
        return self.tools

    @asynccontextmanager
    async def session(self, server_name: str, *, auto_initialize: bool = True):
        session = _FakeSession()
        if auto_initialize:
            await session.initialize()
        yield session


@pytest.fixture
def mcp_server() -> MCPServer:
    return MCPServer(
        id="mcp-1",
        name="财报 MCP",
        transport_type="streamable_http",
        uri="http://localhost:3001/mcp",
        headers_encrypted=encrypt_api_key('{"Authorization":"Bearer test"}', SECRET),
        owner_id="user-1",
        is_active=True,
    )


@pytest.mark.asyncio
async def test_test_mcp_server_connection_does_not_use_async_context_manager(
    mcp_server: MCPServer,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr("langchain_mcp_adapters.client.MultiServerMCPClient", _FakeMultiServerMCPClient)

    result = await mcp_manager.test_mcp_server_connection(mcp_server, secret_key=SECRET)

    assert result["success"] is True
    assert result["tools"][0]["name"] == "get_report"


@pytest.mark.asyncio
async def test_invoke_mcp_tool_does_not_use_async_context_manager(
    mcp_server: MCPServer,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr("langchain_mcp_adapters.client.MultiServerMCPClient", _FakeMultiServerMCPClient)

    result = await mcp_manager.invoke_mcp_tool(mcp_server, "get_report", {"symbol": "600519"}, secret_key=SECRET)

    assert result["success"] is True
    assert result["result"] == {"echo": {"symbol": "600519"}}
