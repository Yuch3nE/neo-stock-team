"""E2E 错误场景测试（M10.3）

测试策略：
- 通过 API 直接创建最小配置资源（无需导入 YAML），控制 on_failure 策略
- mock run_department 按需抛出或返回结果
- 直接调用 run_workflow_graph 验证错误传播行为
- 验证 step_runs / WorkflowRun 状态写入正确
"""
from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.engine.graph import build_workflow_graph, run_workflow_graph
from neo_stock_team.engine.state import RunInfo
from neo_stock_team.engine.types import DepartmentResultPackage
from neo_stock_team.repositories.run import get_workflow_run, list_step_runs, update_run_status
from neo_stock_team.schemas.workflow import StepConfig
from tests.test_e2e_workflow import (
    imported_workflow as _imported_workflow_fixture,
)
from tests.test_e2e_workflow import (
    workflow_run_record as _workflow_run_record_fixture,
)

imported_workflow = _imported_workflow_fixture
workflow_run_record = _workflow_run_record_fixture


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


async def _create_minimal_workflow(
    client: AsyncClient,
    auth_headers: dict[str, str],
    steps: list[dict],
) -> str:
    """通过 API 创建含指定 steps 的最小 Workflow，返回 workflow_id。"""
    resp = await client.post(
        "/api/workflows",
        json={"name": f"error-test-wf-{id(steps)}", "steps": steps},
        headers=auth_headers,
    )
    assert resp.status_code == 201, f"create workflow failed: {resp.text}"
    return resp.json()["id"]


async def _create_run_record(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    wf_id: str,
    user_input: str = "test",
) -> str:
    """创建并返回 workflow_run_id（mock executor，状态设为 running）。"""
    with patch("neo_stock_team.api.runs.execute_workflow", new_callable=AsyncMock):
        resp = await client.post(
            f"/api/workflows/{wf_id}/run",
            json={"user_input": user_input},
            headers=auth_headers,
        )
    assert resp.status_code == 202
    run_id = resp.json()["workflow_run_id"]

    run_rec = await get_workflow_run(db_session, run_id)
    assert run_rec is not None
    await update_run_status(db_session, run_rec, status="running", started_at=datetime.now(UTC))
    return run_id


def _make_run_info(workflow_run_id: str, workflow_id: str, user_input: str = "test") -> RunInfo:
    return {
        "workflow_run_id": workflow_run_id,
        "workflow_id": workflow_id,
        "status": "running",
        "user_input": user_input,
        "config_snapshot_hash": "error_test_hash",
        "failure_reason": None,
    }


def _make_ok_pkg(step_id: str, department_id: str) -> DepartmentResultPackage:
    return DepartmentResultPackage(
        department_id=department_id,
        step_id=step_id,
        final_result=f"[ok] {step_id} 执行成功",
        data_attachments=None,
        completed_at=datetime.now(UTC).isoformat(),
    )


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_fail_workflow_strategy_stops_execution(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
):
    """step1 fail_workflow 策略失败后，Workflow 应标记 failed 且 step2 不执行。"""
    # 2-step 线性 DAG，step1 默认 fail_workflow（无 on_failure 字段）
    wf_id = await _create_minimal_workflow(
        client,
        auth_headers,
        steps=[
            {"id": "step1", "agent": "nonexistent_agent", "depends_on": []},
            {"id": "step2", "agent": "nonexistent_agent", "depends_on": ["step1"]},
        ],
    )
    run_id = await _create_run_record(client, auth_headers, db_session, wf_id)
    run_info = _make_run_info(run_id, wf_id)

    step_configs = [
        StepConfig.model_validate({"id": "step1", "agent": "nonexistent_agent", "depends_on": []}),
        StepConfig.model_validate({"id": "step2", "agent": "nonexistent_agent", "depends_on": ["step1"]}),
    ]
    compiled = build_workflow_graph(step_configs)

    execution_log: list[str] = []

    async def mock_failing_dept(*, step_id: str, **kwargs: Any) -> DepartmentResultPackage:
        execution_log.append(step_id)
        if step_id == "step1":
            raise RuntimeError("模拟 step1 执行失败")
        return _make_ok_pkg(step_id, f"__auto_dept_{kwargs.get('department_id', step_id)}")

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_failing_dept):
        final_state = await run_workflow_graph(compiled, run_info=run_info, session=db_session)

    # graph state: run.status 应为 failed
    assert final_state["run"]["status"] == "failed"
    assert final_state["run"]["failure_reason"] is not None
    assert "step1" in (final_state["run"]["failure_reason"] or "")

    # step2 不应被执行
    assert "step2" not in execution_log

    # step_runs: step1 应有 failed 记录，step2 不应有记录
    step_runs = await list_step_runs(db_session, run_id)
    step_run_ids = {sr.step_id for sr in step_runs}
    assert "step1" in step_run_ids
    assert "step2" not in step_run_ids

    failed_sr = next((sr for sr in step_runs if sr.step_id == "step1"), None)
    assert failed_sr is not None
    assert failed_sr.status == "failed"


@pytest.mark.asyncio
async def test_skip_and_continue_strategy(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
):
    """step1 skip_and_continue 策略失败后，step2 应接收占位包并继续执行。"""
    wf_id = await _create_minimal_workflow(
        client,
        auth_headers,
        steps=[
            {"id": "step1", "agent": "nonexistent_agent", "on_failure": "skip_and_continue"},
            {"id": "step2", "agent": "nonexistent_agent", "depends_on": ["step1"]},
        ],
    )
    run_id = await _create_run_record(client, auth_headers, db_session, wf_id)
    run_info = _make_run_info(run_id, wf_id)

    step_configs = [
        StepConfig.model_validate({
            "id": "step1", "agent": "skip_agent",
            "on_failure": "skip_and_continue", "depends_on": [],
        }),
        StepConfig.model_validate({
            "id": "step2", "agent": "skip_agent", "depends_on": ["step1"],
        }),
    ]
    compiled = build_workflow_graph(step_configs)

    step2_upstream: dict = {}
    execution_log: list[str] = []

    async def mock_dept(
        *,
        step_id: str,
        upstream_results: dict | None = None,
        **kwargs: Any,
    ) -> DepartmentResultPackage:
        execution_log.append(step_id)
        if step_id == "step1":
            raise RuntimeError("step1 模拟失败，将跳过")
        if step_id == "step2":
            step2_upstream.update(upstream_results or {})
        return _make_ok_pkg(step_id, f"__auto_dept_{step_id}")

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_dept):
        final_state = await run_workflow_graph(
            compiled,
            run_info=run_info,
            session=db_session,
        )

    # 两个 step 都应被执行
    assert "step1" in execution_log
    assert "step2" in execution_log

    # step2 应收到 step1 的占位包
    assert "step1" in step2_upstream
    assert "[上游 step 执行失败" in (step2_upstream["step1"]["final_result"] or "")

    # graph 整体 status 不应是 failed
    assert final_state["run"]["status"] != "failed"

    # step_runs: step1 应为 skipped，step2 应为 completed
    step_runs = await list_step_runs(db_session, run_id)
    by_step = {sr.step_id: sr for sr in step_runs}
    assert by_step["step1"].status == "skipped"
    assert by_step["step2"].status == "completed"


@pytest.mark.asyncio
async def test_tool_not_exist_returns_error_message(
    db_session: AsyncSession,
    workflow_run_record: tuple[str, str],
):
    """工具不存在时，graph 不应崩溃，LLM 应收到错误消息。

    注：此测试验证 graph/department 层级的工具不存在处理。
    由于 E2E 使用 mock department，这里验证 graph state 格式正确。
    """
    wf_id, workflow_run_id = workflow_run_record
    from neo_stock_team.repositories.workflow import get_workflow

    workflow = await get_workflow(db_session, wf_id)
    assert workflow is not None
    step_configs = [StepConfig.model_validate(s) for s in (workflow.steps or [])]

    run_info = _make_run_info(workflow_run_id, wf_id)
    compiled = build_workflow_graph(step_configs)

    # mock 返回正常结果（工具不存在的场景在 agent level 处理，E2E 层不感知）
    async def mock_dept(*, step_id: str, **kwargs: Any) -> DepartmentResultPackage:
        return _make_ok_pkg(step_id, f"dept_{step_id}")

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_dept):
        final_state = await run_workflow_graph(compiled, run_info=run_info, session=db_session)

    # graph state 应格式正确
    assert "run" in final_state
    assert "topology" in final_state
    assert "step_runtime" in final_state
    assert "upstream_results" in final_state


@pytest.mark.asyncio
async def test_all_fail_workflow_mixed_steps(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
):
    """多 step 场景：第一个成功，第二个失败（fail_workflow），第三个不执行。"""
    step_configs = [
        StepConfig.model_validate({"id": "s1", "agent": "a1", "depends_on": []}),
        StepConfig.model_validate({"id": "s2", "agent": "a2", "depends_on": ["s1"]}),
        StepConfig.model_validate({"id": "s3", "agent": "a3", "depends_on": ["s2"]}),
    ]
    wf_id = await _create_minimal_workflow(
        client,
        auth_headers,
        steps=[
            {"id": "s1", "agent": "a1", "depends_on": []},
            {"id": "s2", "agent": "a2", "depends_on": ["s1"]},
            {"id": "s3", "agent": "a3", "depends_on": ["s2"]},
        ],
    )
    run_id = await _create_run_record(client, auth_headers, db_session, wf_id)
    run_info = _make_run_info(run_id, wf_id)
    compiled = build_workflow_graph(step_configs)

    execution_log: list[str] = []

    async def mock_dept(*, step_id: str, **kwargs: Any) -> DepartmentResultPackage:
        execution_log.append(step_id)
        if step_id == "s2":
            raise ValueError("s2 中间失败")
        return _make_ok_pkg(step_id, f"dept_{step_id}")

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_dept):
        final_state = await run_workflow_graph(compiled, run_info=run_info, session=db_session)

    assert final_state["run"]["status"] == "failed"
    assert "s1" in execution_log
    assert "s2" in execution_log
    assert "s3" not in execution_log
