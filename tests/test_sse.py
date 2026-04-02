"""SSE 流式端点测试。"""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.repositories.observability import insert_observability_event
from neo_stock_team.repositories.run import create_workflow_run


@pytest.fixture
async def run_record(db_session: AsyncSession, auth_headers: dict[str, str], client: AsyncClient):
    """创建一条 completed workflow_runs 记录，属于 testuser，返回 workflow_run_id 和 auth_headers。"""
    # 先获取当前用户 id
    resp = await client.get("/api/auth/me", headers=auth_headers)
    user_id = resp.json()["id"]

    run = await create_workflow_run(
        db_session,
        workflow_id="wf-test-id",
        user_id=user_id,
        user_input="test",
        status="completed",  # 已完成状态，SSE 回放历史后自动结束
    )
    return run.id, auth_headers


@pytest.mark.asyncio
async def test_sse_stream_history_replay(
    client: AsyncClient,
    run_record,
    db_session: AsyncSession,
):
    """断线重连：GET stream?last_seq=0 应先回放历史事件。"""
    workflow_run_id, headers = run_record

    # 向 observability_events 写入 2 条历史事件
    evt1 = await insert_observability_event(
        db_session,
        workflow_run_id=workflow_run_id,
        event_type="workflow.started",
        level="info",
        payload_json={"workflow_run_id": workflow_run_id},
    )
    evt2 = await insert_observability_event(
        db_session,
        workflow_run_id=workflow_run_id,
        event_type="department.start",
        level="info",
        payload_json={"step_id": "step1"},
    )

    body_chunks = []
    async with client.stream(
        "GET",
        f"/api/workflows/runs/{workflow_run_id}/stream?last_seq=0",
        headers=headers,
    ) as resp:
        assert resp.status_code == 200
        assert "text/event-stream" in resp.headers["content-type"]
        async for chunk in resp.aiter_text():
            body_chunks.append(chunk)

    body = "".join(body_chunks)
    assert f"id: {evt1.id}" in body
    assert f"id: {evt2.id}" in body
    assert "workflow.started" in body
    assert "department.start" in body


@pytest.mark.asyncio
async def test_sse_stream_last_seq_filters_history(
    client: AsyncClient,
    run_record,
    db_session: AsyncSession,
):
    """last_seq=N 时只回放 seq > N 的事件。"""
    workflow_run_id, headers = run_record

    evt1 = await insert_observability_event(
        db_session,
        workflow_run_id=workflow_run_id,
        event_type="workflow.started",
        level="info",
        payload_json={},
    )
    evt2 = await insert_observability_event(
        db_session,
        workflow_run_id=workflow_run_id,
        event_type="department.start",
        level="info",
        payload_json={},
    )

    body_chunks = []
    async with client.stream(
        "GET",
        f"/api/workflows/runs/{workflow_run_id}/stream?last_seq={evt1.id}",
        headers=headers,
    ) as resp:
        async for chunk in resp.aiter_text():
            body_chunks.append(chunk)

    body = "".join(body_chunks)
    # evt1 不应出现（seq <= last_seq）
    assert f"id: {evt1.id}" not in body
    # evt2 应出现
    assert f"id: {evt2.id}" in body


@pytest.mark.asyncio
async def test_sse_stream_last_event_id_header_filters_history(
    client: AsyncClient,
    run_record,
    db_session: AsyncSession,
):
    """Last-Event-ID header 断线续传时，应与 last_seq 一样只回放后续事件。"""
    workflow_run_id, headers = run_record

    evt1 = await insert_observability_event(
        db_session,
        workflow_run_id=workflow_run_id,
        event_type="workflow.started",
        level="info",
        payload_json={},
    )
    evt2 = await insert_observability_event(
        db_session,
        workflow_run_id=workflow_run_id,
        event_type="department.start",
        level="info",
        payload_json={},
    )

    request_headers = {
        **headers,
        "Last-Event-ID": str(evt1.id),
    }

    body_chunks = []
    async with client.stream(
        "GET",
        f"/api/workflows/runs/{workflow_run_id}/stream?last_seq=0",
        headers=request_headers,
    ) as resp:
        async for chunk in resp.aiter_text():
            body_chunks.append(chunk)

    body = "".join(body_chunks)
    assert f"id: {evt1.id}" not in body
    assert f"id: {evt2.id}" in body


@pytest.mark.asyncio
async def test_sse_stream_run_not_found(client: AsyncClient, auth_headers: dict[str, str]):
    """对不存在的 workflow_run_id 发起 SSE 应返回 404。"""
    resp = await client.get(
        "/api/workflows/runs/nonexistent-run-id/stream",
        headers=auth_headers,
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_sse_stream_realtime_event(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
):
    """SSE 能实时接收到 EventBus 发布的新事件。"""
    import asyncio

    # 使用 running 状态的 run，SSE 会等待实时事件
    resp = await client.get("/api/auth/me", headers=auth_headers)
    user_id = resp.json()["id"]

    run = await create_workflow_run(
        db_session,
        workflow_id="wf-realtime-id",
        user_id=user_id,
        user_input="test",
        status="running",
    )
    workflow_run_id = run.id

    from neo_stock_team.engine.events import event_bus

    received = []

    async def _consume():
        async with client.stream(
            "GET",
            f"/api/workflows/runs/{workflow_run_id}/stream?last_seq=0",
            headers=auth_headers,
        ) as resp:
            assert resp.status_code == 200
            async for chunk in resp.aiter_text():
                if chunk.strip():
                    received.append(chunk)

    consume_task = asyncio.create_task(_consume())
    await asyncio.sleep(0.05)  # 等待 SSE handler 注册队列

    await event_bus.publish(
        workflow_run_id,
        {
            "seq": 999,
            "event_type": "workflow.completed",
            "data": {"workflow_run_id": workflow_run_id},
        },
    )
    await event_bus.close_channel(workflow_run_id)

    await asyncio.wait_for(consume_task, timeout=5.0)

    full = "".join(received)
    assert "workflow.completed" in full
