from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from neo_stock_team.models.agent import Agent


@pytest.fixture
def api_tool_payload() -> dict:
    return {
        "name": "get_quote",
        "description": "获取实时行情",
        "method": "GET",
        "url": "https://api.example.com/stocks/{symbol}",
        "query_params": {"market": "cn"},
        "params_schema": {
            "type": "object",
            "properties": {"symbol": {"type": "string"}},
            "required": ["symbol"],
        },
        "auth_type": "none",
        "timeout_seconds": 20,
        "is_data_source": True,
        "data_type": "json",
        "is_active": True,
    }


def test_api_tool_create_rejects_body_template_for_get():
    from neo_stock_team.schemas.api_tool import APIToolCreate

    with pytest.raises(ValueError, match="GET/DELETE"):
        APIToolCreate(
            name="bad_get",
            description="bad",
            method="GET",
            url="https://api.example.com/items",
            body_template='{"symbol": "{symbol}"}',
            params_schema={"type": "object"},
        )


def test_api_tool_create_accepts_post_body_template():
    from neo_stock_team.schemas.api_tool import APIToolCreate

    model = APIToolCreate(
        name="create_order",
        description="创建订单",
        method="POST",
        url="https://api.example.com/orders",
        body_template='{"symbol": "{symbol}", "amount": {amount}}',
        params_schema={"type": "object"},
    )
    assert model.body_template is not None


@pytest.mark.asyncio
async def test_create_api_tool(client: AsyncClient, auth_headers: dict[str, str], db_session, api_tool_payload: dict):
    from neo_stock_team.models.api_tool import APITool

    resp = await client.post("/api/api-tools", json=api_tool_payload, headers=auth_headers)
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "get_quote"
    assert data["method"] == "GET"
    assert data["url"] == "https://api.example.com/stocks/{symbol}"
    assert data["is_data_source"] is True
    assert data["last_test_success"] is None

    record = await db_session.scalar(select(APITool).where(APITool.id == data["id"]))
    assert record is not None
    assert record.query_params == {"market": "cn"}


@pytest.mark.asyncio
async def test_delete_api_tool_rejected_when_agent_references_it(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session,
    api_tool_payload: dict,
):
    create_resp = await client.post("/api/api-tools", json=api_tool_payload, headers=auth_headers)
    tool_id = create_resp.json()["id"]

    me_resp = await client.get("/api/auth/me", headers=auth_headers)
    owner_id = me_resp.json()["id"]

    agent = Agent(
        name="引用 API 工具的助手",
        system_prompt="test",
        owner_id=owner_id,
        tool_sources_json=[{"type": "api", "api_tool_id": tool_id}],
    )
    db_session.add(agent)
    await db_session.commit()

    resp = await client.delete(f"/api/api-tools/{tool_id}", headers=auth_headers)
    assert resp.status_code == 409
    assert "引用" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_test_api_tool_updates_status(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session,
    api_tool_payload: dict,
    monkeypatch: pytest.MonkeyPatch,
):
    from neo_stock_team.models.api_tool import APITool

    async def fake_test_api_tool(*args, **kwargs):
        return {
            "success": True,
            "status_code": 200,
            "latency_ms": 12,
            "request_url": "https://api.example.com/stocks/600519",
            "request_headers": {"Accept": "application/json"},
            "request_query_params": {"market": "cn", "symbol": "600519"},
            "request_body": None,
            "response_raw": '{"price": 123.45}',
            "response_extracted": {"price": 123.45},
            "error_message": None,
        }

    monkeypatch.setattr("neo_stock_team.api.api_tools.test_api_tool", fake_test_api_tool)

    create_resp = await client.post("/api/api-tools", json=api_tool_payload, headers=auth_headers)
    tool_id = create_resp.json()["id"]

    resp = await client.post(
        f"/api/api-tools/{tool_id}/test",
        json={"args": {"symbol": "600519"}},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["success"] is True
    assert payload["status_code"] == 200
    assert payload["response_extracted"] == {"price": 123.45}

    record = await db_session.scalar(select(APITool).where(APITool.id == tool_id))
    assert record is not None
    assert record.last_test_success is True
    assert record.last_tested_at is not None
