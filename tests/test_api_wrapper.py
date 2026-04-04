from __future__ import annotations

from types import SimpleNamespace

import httpx
import pytest

PUBLIC_DNS_RESULT = [(None, None, None, None, ("8.8.8.8", 0))]
LOOPBACK_DNS_RESULT = [(None, None, None, None, ("127.0.0.1", 0))]


def make_api_tool(**overrides):
    defaults = {
        "id": "tool-1",
        "name": "get_quote",
        "description": "获取实时行情",
        "method": "GET",
        "url": "https://api.example.com/stocks/{symbol}",
        "headers": {"Accept": "application/json"},
        "query_params": {"market": "cn"},
        "body_template": None,
        "params_schema": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string", "description": "股票代码"},
                "limit": {"type": "integer", "description": "返回条数"},
            },
            "required": ["symbol"],
        },
        "response_extract": None,
        "auth_type": "none",
        "auth_config": None,
        "timeout_seconds": 10,
        "is_data_source": False,
        "data_type": None,
        "is_active": True,
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


class FakeAsyncClient:
    last_request: dict | None = None
    response: httpx.Response | None = None
    error: Exception | None = None

    def __init__(self, *, timeout: int, follow_redirects: bool):
        self.timeout = timeout
        self.follow_redirects = follow_redirects

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def request(self, method, url, *, headers=None, params=None, json=None):
        FakeAsyncClient.last_request = {
            "method": method,
            "url": str(url),
            "headers": headers,
            "params": params,
            "json": json,
            "timeout": self.timeout,
            "follow_redirects": self.follow_redirects,
        }
        if FakeAsyncClient.error is not None:
            raise FakeAsyncClient.error
        assert FakeAsyncClient.response is not None
        return FakeAsyncClient.response


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch):
    FakeAsyncClient.last_request = None
    FakeAsyncClient.response = None
    FakeAsyncClient.error = None
    monkeypatch.delenv("TEST_BEARER_TOKEN", raising=False)
    monkeypatch.delenv("TEST_API_KEY", raising=False)
    monkeypatch.delenv("TEST_BASIC_USER", raising=False)
    monkeypatch.delenv("TEST_BASIC_PASS", raising=False)


@pytest.mark.asyncio
async def test_test_api_tool_renders_url_query_and_json_body(monkeypatch: pytest.MonkeyPatch):
    from neo_stock_team.tools.api_wrapper import test_api_tool

    tool = make_api_tool(
        method="POST",
        url="https://api.example.com/stocks/{symbol}/analysis",
        body_template='{"symbol": "{symbol}", "limit": {limit}}',
        response_extract="$.data",
    )
    FakeAsyncClient.response = httpx.Response(
        200,
        json={"data": {"score": 88}},
        request=httpx.Request("POST", "https://api.example.com"),
    )
    monkeypatch.setattr("neo_stock_team.tools.api_wrapper.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(
        "neo_stock_team.tools.api_wrapper.socket.getaddrinfo",
        lambda *args, **kwargs: PUBLIC_DNS_RESULT,
    )

    result = await test_api_tool(tool, {"symbol": "600519", "limit": 5})

    assert result["success"] is True
    assert result["response_extracted"] == {"score": 88}
    assert FakeAsyncClient.last_request == {
        "method": "POST",
        "url": "https://api.example.com/stocks/600519/analysis",
        "headers": {"Accept": "application/json"},
        "params": {"market": "cn", "symbol": "600519", "limit": 5},
        "json": {"symbol": "600519", "limit": 5},
        "timeout": 10,
        "follow_redirects": False,
    }


@pytest.mark.asyncio
async def test_test_api_tool_supports_bearer_api_key_and_basic_auth(monkeypatch: pytest.MonkeyPatch):
    from neo_stock_team.tools.api_wrapper import test_api_tool

    monkeypatch.setenv("TEST_BEARER_TOKEN", "token-123")
    monkeypatch.setenv("TEST_API_KEY", "key-123")
    monkeypatch.setenv("TEST_BASIC_USER", "demo-user")
    monkeypatch.setenv("TEST_BASIC_PASS", "demo-pass")
    monkeypatch.setattr("neo_stock_team.tools.api_wrapper.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(
        "neo_stock_team.tools.api_wrapper.socket.getaddrinfo",
        lambda *args, **kwargs: PUBLIC_DNS_RESULT,
    )
    FakeAsyncClient.response = httpx.Response(200, text="ok", request=httpx.Request("GET", "https://api.example.com"))

    await test_api_tool(
        make_api_tool(auth_type="bearer", auth_config={"token_env": "TEST_BEARER_TOKEN"}),
        {"symbol": "600519"},
    )
    assert FakeAsyncClient.last_request["headers"]["Authorization"] == "Bearer token-123"

    await test_api_tool(
        make_api_tool(auth_type="api_key", auth_config={"header": "X-API-Key", "key_env": "TEST_API_KEY"}),
        {"symbol": "600519"},
    )
    assert FakeAsyncClient.last_request["headers"]["X-API-Key"] == "key-123"

    await test_api_tool(
        make_api_tool(
            auth_type="basic",
            auth_config={"username_env": "TEST_BASIC_USER", "password_env": "TEST_BASIC_PASS"},
        ),
        {"symbol": "600519"},
    )
    assert FakeAsyncClient.last_request["headers"]["Authorization"].startswith("Basic ")


@pytest.mark.asyncio
async def test_test_api_tool_returns_raw_text_when_response_is_not_json(monkeypatch: pytest.MonkeyPatch):
    from neo_stock_team.tools.api_wrapper import test_api_tool

    FakeAsyncClient.response = httpx.Response(
        200,
        text="plain-text-result",
        headers={"Content-Type": "text/plain"},
        request=httpx.Request("GET", "https://api.example.com"),
    )
    monkeypatch.setattr("neo_stock_team.tools.api_wrapper.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(
        "neo_stock_team.tools.api_wrapper.socket.getaddrinfo",
        lambda *args, **kwargs: PUBLIC_DNS_RESULT,
    )

    result = await test_api_tool(make_api_tool(), {"symbol": "600519"})

    assert result["success"] is True
    assert result["response_raw"] == "plain-text-result"
    assert result["response_extracted"] == "plain-text-result"


@pytest.mark.asyncio
async def test_test_api_tool_rejects_non_json_extract(monkeypatch: pytest.MonkeyPatch):
    from neo_stock_team.tools.api_wrapper import test_api_tool

    FakeAsyncClient.response = httpx.Response(
        200,
        text="plain-text-result",
        headers={"Content-Type": "text/plain"},
        request=httpx.Request("GET", "https://api.example.com"),
    )
    monkeypatch.setattr("neo_stock_team.tools.api_wrapper.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(
        "neo_stock_team.tools.api_wrapper.socket.getaddrinfo",
        lambda *args, **kwargs: PUBLIC_DNS_RESULT,
    )

    result = await test_api_tool(
        make_api_tool(response_extract="$.data"),
        {"symbol": "600519"},
    )

    assert result["success"] is False
    assert "JSON" in result["error_message"]


@pytest.mark.asyncio
async def test_test_api_tool_rejects_private_targets(monkeypatch: pytest.MonkeyPatch):
    from neo_stock_team.tools.api_wrapper import test_api_tool

    monkeypatch.setattr(
        "neo_stock_team.tools.api_wrapper.socket.getaddrinfo",
        lambda *args, **kwargs: LOOPBACK_DNS_RESULT,
    )
    result = await test_api_tool(make_api_tool(url="https://blocked.example.com/data"), {"symbol": "600519"})
    assert result["success"] is False
    assert "SSRF" in result["error_message"]


@pytest.mark.asyncio
async def test_test_api_tool_returns_network_error(monkeypatch: pytest.MonkeyPatch):
    from neo_stock_team.tools.api_wrapper import test_api_tool

    FakeAsyncClient.error = httpx.ConnectTimeout("timeout")
    monkeypatch.setattr("neo_stock_team.tools.api_wrapper.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(
        "neo_stock_team.tools.api_wrapper.socket.getaddrinfo",
        lambda *args, **kwargs: PUBLIC_DNS_RESULT,
    )

    result = await test_api_tool(make_api_tool(), {"symbol": "600519"})
    assert result["success"] is False
    assert "timeout" in result["error_message"]


@pytest.mark.asyncio
async def test_build_dynamic_api_tool_preserves_data_source(monkeypatch: pytest.MonkeyPatch):
    from neo_stock_team.tools.api_wrapper import build_dynamic_api_tool

    FakeAsyncClient.response = httpx.Response(
        200,
        json={"data": {"price": 100}},
        request=httpx.Request("GET", "https://api.example.com"),
    )
    monkeypatch.setattr("neo_stock_team.tools.api_wrapper.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(
        "neo_stock_team.tools.api_wrapper.socket.getaddrinfo",
        lambda *args, **kwargs: PUBLIC_DNS_RESULT,
    )

    tool = build_dynamic_api_tool(
        make_api_tool(is_data_source=True, data_type="json", response_extract="$.data")
    )
    result = await tool.ainvoke({"symbol": "600519"})

    assert result == {"price": 100}
    assert getattr(tool, "is_data_source", False) is True
    assert getattr(tool, "data_type", None) == "json"
