from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from neo_stock_team.models.agent import Agent


@pytest.fixture
def api_tool_payload() -> dict:
    return {
        "name": "景点搜索",
        "description": "按城市查询热门景点",
        "method": "POST",
        "url": "https://api.example.com/attractions/{city}",
        "request_content_type": "application/json",
        "input_params": [
            {
                "name": "city",
                "description": "要查询的城市名称",
                "type": "string",
                "location": "path",
                "required": True,
                "fill_mode": "llm",
            },
            {
                "name": "keyword",
                "description": "景点关键词",
                "type": "string",
                "location": "body",
                "required": False,
                "fill_mode": "llm",
            },
            {
                "name": "page",
                "description": "页码",
                "type": "integer",
                "location": "query",
                "required": False,
                "fill_mode": "llm",
            },
        ],
        "output_params": [
            {
                "name": "city",
                "description": "城市名称",
                "type": "string",
                "children": [],
            },
            {
                "name": "attractions",
                "description": "景点列表及详细信息",
                "type": "array",
                "children": [],
            },
        ],
        "examples": [
            {
                "query": "帮我找杭州西湖周边景点",
                "input_param": "city",
                "value": "杭州",
            }
        ],
        "auth_type": "none",
        "timeout_seconds": 20,
        "is_data_source": True,
        "data_type": "json",
        "is_active": True,
    }


def test_api_tool_create_rejects_body_param_for_get():
    from neo_stock_team.schemas.api_tool import APIToolCreate

    with pytest.raises(ValueError, match="GET/DELETE"):
        APIToolCreate(
            name="bad_get",
            description="bad",
            method="GET",
            url="https://api.example.com/items/{symbol}",
            request_content_type="application/json",
            input_params=[
                {
                    "name": "symbol",
                    "description": "股票代码",
                    "type": "string",
                    "location": "path",
                    "required": True,
                    "fill_mode": "llm",
                },
                {
                    "name": "limit",
                    "description": "条数",
                    "type": "integer",
                    "location": "body",
                    "required": False,
                    "fill_mode": "llm",
                },
            ],
        )


def test_api_tool_create_requires_path_params_to_match_url():
    from neo_stock_team.schemas.api_tool import APIToolCreate

    with pytest.raises(ValueError, match="URL 占位符"):
        APIToolCreate(
            name="create_order",
            description="创建订单",
            method="POST",
            url="https://api.example.com/orders/{symbol}",
            request_content_type="application/json",
            input_params=[
                {
                    "name": "amount",
                    "description": "下单数量",
                    "type": "integer",
                    "location": "body",
                    "required": True,
                    "fill_mode": "llm",
                }
            ],
        )


@pytest.mark.asyncio
async def test_create_api_tool(client: AsyncClient, auth_headers: dict[str, str], db_session, api_tool_payload: dict):
    from neo_stock_team.models.api_tool import APITool

    resp = await client.post("/api/api-tools", json=api_tool_payload, headers=auth_headers)
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "景点搜索"
    assert data["method"] == "POST"
    assert data["url"] == "https://api.example.com/attractions/{city}"
    assert data["request_content_type"] == "application/json"
    assert data["is_data_source"] is True
    assert data["last_test_success"] is None
    assert data["input_params"][0]["location"] == "path"
    assert data["output_params"][1]["name"] == "attractions"

    record = await db_session.scalar(select(APITool).where(APITool.id == data["id"]))
    assert record is not None
    assert record.input_params[0]["name"] == "city"
    assert record.examples[0]["value"] == "杭州"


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
            "request_url": "https://api.example.com/attractions/杭州",
            "request_headers": {"X-Trace-Id": "trace-1"},
            "request_query_params": {"page": 1},
            "request_body": {"keyword": "西湖"},
            "response_raw": '{"city":"杭州","attractions":[{"name":"西湖"}]}',
            "response_extracted": {"city": "杭州", "attractions": [{"name": "西湖"}]},
            "error_message": None,
        }

    monkeypatch.setattr("neo_stock_team.api.api_tools.test_api_tool", fake_test_api_tool)

    create_resp = await client.post("/api/api-tools", json=api_tool_payload, headers=auth_headers)
    tool_id = create_resp.json()["id"]

    resp = await client.post(
        f"/api/api-tools/{tool_id}/test",
        json={"args": {"city": "杭州", "keyword": "西湖", "page": 1}},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["success"] is True
    assert payload["status_code"] == 200
    assert payload["request_body"] == {"keyword": "西湖"}
    assert payload["response_extracted"] == {"city": "杭州", "attractions": [{"name": "西湖"}]}

    record = await db_session.scalar(select(APITool).where(APITool.id == tool_id))
    assert record is not None
    assert record.last_test_success is True
    assert record.last_tested_at is not None


@pytest.mark.asyncio
async def test_test_draft_api_tool_does_not_persist_status(
    client: AsyncClient,
    auth_headers: dict[str, str],
    api_tool_payload: dict,
    monkeypatch: pytest.MonkeyPatch,
):
    async def fake_test_api_tool(*args, **kwargs):
        return {
            "success": True,
            "status_code": 200,
            "latency_ms": 8,
            "request_url": "https://api.example.com/attractions/杭州",
            "request_headers": {"X-Trace-Id": "trace-draft"},
            "request_query_params": {"page": 1},
            "request_body": {"keyword": "西湖"},
            "response_raw": '{"city":"杭州","attractions":[{"name":"西湖"}]}',
            "response_extracted": {"city": "杭州", "attractions": [{"name": "西湖"}]},
            "error_message": None,
        }

    monkeypatch.setattr("neo_stock_team.api.api_tools.test_api_tool", fake_test_api_tool)

    resp = await client.post(
        "/api/api-tools/test-draft",
        json={
            "tool": api_tool_payload,
            "args": {"city": "杭州", "keyword": "西湖", "page": 1},
        },
        headers=auth_headers,
    )

    assert resp.status_code == 200
    payload = resp.json()
    assert payload["success"] is True
    assert payload["request_body"] == {"keyword": "西湖"}
    assert payload["response_extracted"] == {"city": "杭州", "attractions": [{"name": "西湖"}]}
