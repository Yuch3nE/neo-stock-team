"""运行记录仓库测试。"""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.repositories.run import create_workflow_run, get_workflow_run


@pytest.mark.asyncio
async def test_get_workflow_run_accepts_workflow_run_id_keyword(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
):
    """get_workflow_run 应使用 workflow_run_id 命名查询参数。"""
    resp = await client.get("/api/auth/me", headers=auth_headers)
    user_id = resp.json()["id"]

    workflow_run = await create_workflow_run(
        db_session,
        workflow_id="wf-test-id",
        user_id=user_id,
        user_input="test",
        status="pending",
    )

    loaded = await get_workflow_run(
        db_session,
        workflow_run_id=workflow_run.id,
    )

    assert loaded is not None
    assert loaded.id == workflow_run.id
