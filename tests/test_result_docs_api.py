"""result_docs API 端点测试（M7.5, M7.6）。"""

from __future__ import annotations

from datetime import UTC, datetime
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.repositories.result import create_result_doc
from neo_stock_team.repositories.run import create_step_run, create_workflow_run


@pytest.fixture
async def run_with_docs(db_session: AsyncSession, auth_headers: dict[str, str], client: AsyncClient):
    """创建一条 workflow_run + step_run + 两条 result_docs，返回 (workflow_run_id, doc_id)。"""
    # 创建 workflow_run（需要先有 workflow，这里直接写 DB 绕过 API 层）
    run = await create_workflow_run(
        db_session,
        id="wr-api-doc-1",
        workflow_id="wf-api-1",
        user_id=(await _get_user_id(client, auth_headers)),
        user_input="test",
        status="completed",
        thread_id="wr-api-doc-1",
    )

    step_run = await create_step_run(
        db_session,
        workflow_run_id=run.id,
        step_id="step-api",
        department_id="dept-api",
        status="completed",
        started_at=datetime.now(UTC),
    )

    doc = await create_result_doc(
        db_session,
        workflow_run_id=run.id,
        step_run_id=step_run.id,
        source_type="department",
        source_id="dept-api",
        doc_type="final_result",
        content="API test final result",
    )

    return run.id, doc.id


async def _get_user_id(client: AsyncClient, auth_headers: dict[str, str]) -> str:
    """获取当前登录用户的 ID。"""
    resp = await client.get("/api/auth/me", headers=auth_headers)
    return resp.json()["id"]


@pytest.mark.asyncio
async def test_get_run_docs_returns_list(
    client: AsyncClient, auth_headers: dict[str, str], run_with_docs
) -> None:
    """GET /runs/{workflow_run_id}/docs 应返回文档列表。"""
    workflow_run_id, _ = run_with_docs
    resp = await client.get(
        f"/api/workflows/runs/{workflow_run_id}/docs",
        headers=auth_headers,
    )
    assert resp.status_code == 200
    docs = resp.json()
    assert isinstance(docs, list)
    assert len(docs) >= 1
    assert docs[0]["doc_type"] == "final_result"
    assert docs[0]["content"] == "API test final result"


@pytest.mark.asyncio
async def test_get_run_docs_not_found(client: AsyncClient, auth_headers: dict[str, str]) -> None:
    """查询不存在的运行的 docs 应返回 404。"""
    resp = await client.get(
        "/api/workflows/runs/nonexistent-run/docs",
        headers=auth_headers,
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_get_single_doc(
    client: AsyncClient, auth_headers: dict[str, str], run_with_docs
) -> None:
    """GET /api/result-docs/{doc_id} 应返回单个文档。"""
    _, doc_id = run_with_docs
    resp = await client.get(f"/api/result-docs/{doc_id}", headers=auth_headers)
    assert resp.status_code == 200
    doc = resp.json()
    assert doc["id"] == doc_id
    assert doc["doc_type"] == "final_result"
    assert doc["content"] == "API test final result"


@pytest.mark.asyncio
async def test_get_single_doc_not_found(client: AsyncClient, auth_headers: dict[str, str]) -> None:
    """查询不存在的 doc_id 应返回 404。"""
    resp = await client.get("/api/result-docs/nonexistent-doc", headers=auth_headers)
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_list_runs_pagination(
    client: AsyncClient, auth_headers: dict[str, str], run_with_docs
) -> None:
    """GET /api/workflows/runs 应支持 offset/limit 分页参数。"""
    resp = await client.get(
        "/api/workflows/runs?offset=0&limit=5",
        headers=auth_headers,
    )
    assert resp.status_code == 200
    runs = resp.json()
    assert isinstance(runs, list)
    assert len(runs) <= 5


@pytest.mark.asyncio
async def test_list_runs_pagination_offset(
    client: AsyncClient, auth_headers: dict[str, str], run_with_docs
) -> None:
    """offset 超出总数时应返回空列表。"""
    resp = await client.get(
        "/api/workflows/runs?offset=9999&limit=10",
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert resp.json() == []
