"""Workflow 运行 API 集成测试。"""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient


@pytest.fixture
async def workflow_and_headers(client: AsyncClient, auth_headers: dict[str, str]):
    """创建测试用 Workflow，返回 (workflow_id, auth_headers)。"""
    resp = await client.post(
        "/api/workflows",
        json={
            "name": "测试工作流",
            "steps": [
                {"id": "step1", "agent": "agent1", "depends_on": []},
            ],
        },
        headers=auth_headers,
    )
    assert resp.status_code == 201
    return resp.json()["id"], auth_headers


@pytest.mark.asyncio
async def test_start_run_returns_workflow_run_id(
    client: AsyncClient, workflow_and_headers
):
    """POST /run 应立即返回 202 和 workflow_run_id。"""
    workflow_id, headers = workflow_and_headers

    # mock execute_workflow 防止真实执行（需要 LLM/DB）
    with patch(
        "neo_stock_team.api.runs.execute_workflow",
        new_callable=AsyncMock,
    ) as mock_exec:
        mock_exec.return_value = None
        resp = await client.post(
            f"/api/workflows/{workflow_id}/run",
            json={"user_input": "测试输入"},
            headers=headers,
        )

    assert resp.status_code == 202
    data = resp.json()
    assert "workflow_run_id" in data
    assert len(data["workflow_run_id"]) == 36  # UUID 格式


@pytest.mark.asyncio
async def test_get_run_status(client: AsyncClient, workflow_and_headers):
    """GET /runs/{workflow_run_id} 应返回运行状态。"""
    workflow_id, headers = workflow_and_headers

    with patch(
        "neo_stock_team.api.runs.execute_workflow",
        new_callable=AsyncMock,
    ):
        resp = await client.post(
            f"/api/workflows/{workflow_id}/run",
            json={"user_input": ""},
            headers=headers,
        )
    workflow_run_id = resp.json()["workflow_run_id"]

    resp = await client.get(f"/api/workflows/runs/{workflow_run_id}", headers=headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["id"] == workflow_run_id
    assert data["workflow_id"] == workflow_id
    assert data["status"] in ("pending", "running", "completed", "failed")


@pytest.mark.asyncio
async def test_get_run_not_found(client: AsyncClient, auth_headers: dict[str, str]):
    """查询不存在的 workflow_run_id 应返回 404。"""
    resp = await client.get(
        "/api/workflows/runs/nonexistent-id", headers=auth_headers
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_cancel_run(client: AsyncClient, workflow_and_headers):
    """POST /cancel 应将状态更新为 cancelled（当运行处于 pending 状态时）。"""
    workflow_id, headers = workflow_and_headers

    with patch(
        "neo_stock_team.api.runs.execute_workflow",
        new_callable=AsyncMock,
    ):
        resp = await client.post(
            f"/api/workflows/{workflow_id}/run",
            json={"user_input": ""},
            headers=headers,
        )
    workflow_run_id = resp.json()["workflow_run_id"]

    resp = await client.post(
        f"/api/workflows/runs/{workflow_run_id}/cancel", headers=headers
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "cancelled"

    # 验证状态已持久化
    resp = await client.get(f"/api/workflows/runs/{workflow_run_id}", headers=headers)
    assert resp.json()["status"] == "cancelled"


@pytest.mark.asyncio
async def test_cancel_already_cancelled(client: AsyncClient, workflow_and_headers):
    """取消已 cancelled 的运行应返回 409。"""
    workflow_id, headers = workflow_and_headers

    with patch(
        "neo_stock_team.api.runs.execute_workflow",
        new_callable=AsyncMock,
    ):
        resp = await client.post(
            f"/api/workflows/{workflow_id}/run",
            json={"user_input": ""},
            headers=headers,
        )
    workflow_run_id = resp.json()["workflow_run_id"]

    await client.post(f"/api/workflows/runs/{workflow_run_id}/cancel", headers=headers)
    resp = await client.post(f"/api/workflows/runs/{workflow_run_id}/cancel", headers=headers)
    assert resp.status_code == 409


@pytest.mark.asyncio
async def test_list_runs(client: AsyncClient, workflow_and_headers):
    """GET /runs 应返回列表。"""
    workflow_id, headers = workflow_and_headers

    with patch(
        "neo_stock_team.api.runs.execute_workflow",
        new_callable=AsyncMock,
    ):
        await client.post(
            f"/api/workflows/{workflow_id}/run",
            json={"user_input": ""},
            headers=headers,
        )

    resp = await client.get("/api/workflows/runs", headers=headers)
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)
    assert len(resp.json()) >= 1


@pytest.mark.asyncio
async def test_start_run_workflow_not_found(client: AsyncClient, auth_headers: dict[str, str]):
    """对不存在的 Workflow 发起运行应返回 404。"""
    resp = await client.post(
        "/api/workflows/nonexistent-wf-id/run",
        json={"user_input": ""},
        headers=auth_headers,
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_get_topology(client: AsyncClient, workflow_and_headers):
    """GET /topology 应返回 DAG 结构。"""
    workflow_id, headers = workflow_and_headers

    resp = await client.get(
        f"/api/workflows/{workflow_id}/topology", headers=headers
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "steps" in data
    assert "dependencies" in data
    assert "step1" in data["steps"]
