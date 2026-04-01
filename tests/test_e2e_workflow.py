"""E2E 后端测试 — Happy Path（M10.2）

测试策略：
- 通过 YAML import API 导入示例配置（seed data 在 db_session 的嵌套事务中）
- mock run_department，返回确定性 DepartmentResultPackage
- 直接调用 run_workflow_graph（跳过 execute_workflow，避免 async_session_factory 差异）
- 通过 db_session 查询验证四张表的数据完整性
"""
from __future__ import annotations

import os
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.engine.graph import build_workflow_graph, run_workflow_graph
from neo_stock_team.engine.state import RunInfo
from neo_stock_team.engine.types import DepartmentResultPackage
from neo_stock_team.models.observability import ObservabilityEvent
from neo_stock_team.models.result import ResultDoc
from neo_stock_team.models.run import StepRun, WorkflowRun
from neo_stock_team.repositories.run import get_workflow_run, list_step_runs, update_run_status
from neo_stock_team.repositories.workflow import get_workflow
from neo_stock_team.schemas.workflow import StepConfig

# 示例配置文件路径
_SIMPLE_YAML = Path(__file__).parent.parent / "configs" / "examples" / "stock-analysis-simple.yaml"


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
async def imported_workflow(client: AsyncClient, auth_headers: dict[str, str]) -> dict:
    """通过 /api/config/import 导入示例配置，返回 import 结果 JSON。"""
    with _SIMPLE_YAML.open("rb") as f:
        resp = await client.post(
            "/api/config/import",
            files={"file": ("stock-analysis-simple.yaml", f, "application/x-yaml")},
            headers=auth_headers,
        )
    assert resp.status_code == 200, f"import failed: {resp.text}"
    return resp.json()


@pytest.fixture
async def workflow_run_record(
    client: AsyncClient,
    auth_headers: dict[str, str],
    imported_workflow: dict,
    db_session: AsyncSession,
) -> tuple[str, str]:
    """创建 WorkflowRun 记录并返回 (workflow_id, workflow_run_id)。

    使用 mocked execute_workflow 仅创建 DB 记录，不执行实际 graph。
    """
    wf_id = imported_workflow["workflow"]["id"]

    with patch("neo_stock_team.api.runs.execute_workflow", new_callable=AsyncMock):
        resp = await client.post(
            f"/api/workflows/{wf_id}/run",
            json={"user_input": "分析贵州茅台 600519"},
            headers=auth_headers,
        )
    assert resp.status_code == 202
    workflow_run_id = resp.json()["workflow_run_id"]

    # 手动将状态更新为 running（模拟 execute_workflow 的初始化步骤）
    run_rec = await get_workflow_run(db_session, workflow_run_id)
    assert run_rec is not None
    await update_run_status(db_session, run_rec, status="running", started_at=datetime.now(UTC))

    return wf_id, workflow_run_id


def _make_mock_run_department(step_contents: dict[str, str] | None = None):
    """创建 mock run_department 函数，返回确定性 DepartmentResultPackage。"""

    async def _mock(
        *,
        department_id: str,
        step_id: str,
        upstream_results: dict | None = None,
        user_input: str | None = None,
        session: AsyncSession,
        event_emitter=None,
        mcp_client=None,
    ) -> DepartmentResultPackage:
        content = (step_contents or {}).get(
            step_id,
            f"[mock] step={step_id} dept={department_id} 的执行结果",
        )
        return DepartmentResultPackage(
            department_id=department_id,
            step_id=step_id,
            final_result=content,
            data_attachments=None,
            completed_at=datetime.now(UTC).isoformat(),
        )

    return _mock


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_e2e_import_creates_resources(
    client: AsyncClient,
    auth_headers: dict[str, str],
    imported_workflow: dict,
):
    """导入 YAML 后，Agents / Departments / Workflow 均应存在于 DB。"""
    result = imported_workflow
    assert result["workflow"]["action"] in ("created", "updated")
    assert len(result["agents"]) == 3
    assert len(result["departments"]) == 2

    # 验证 Agent 可通过 API 查到
    resp = await client.get("/api/agents", headers=auth_headers)
    agent_ids = {a["id"] for a in resp.json()}
    assert "data_collector" in agent_ids
    assert "fundamental_analyst" in agent_ids
    assert "research_manager" in agent_ids

    # 验证 Workflow 可查到
    wf_id = result["workflow"]["id"]
    resp = await client.get(f"/api/workflows/{wf_id}", headers=auth_headers)
    assert resp.status_code == 200
    wf = resp.json()
    assert len(wf["steps"]) == 2


@pytest.mark.asyncio
async def test_e2e_happy_path(
    db_session: AsyncSession,
    workflow_run_record: tuple[str, str],
):
    """完整 2-step Workflow 执行：结果写入 step_runs 和 result_docs。"""
    wf_id, workflow_run_id = workflow_run_record

    step_contents = {
        "data_research": "股票 600519（贵州茅台）基础数据整理完毕。PE=28.5，毛利率75%，近三年营收稳定增长。",
        "analysis": "贵州茅台基本面优秀。护城河宽广，财务健康，估值合理。投资评级：推荐。",
    }

    workflow = await get_workflow(db_session, wf_id)
    assert workflow is not None
    step_configs = [StepConfig.model_validate(s) for s in (workflow.steps or [])]

    run_info: RunInfo = {
        "workflow_run_id": workflow_run_id,
        "workflow_id": wf_id,
        "status": "running",
        "user_input": "分析贵州茅台 600519",
        "config_snapshot_hash": "test_e2e_hash",
        "failure_reason": None,
    }

    compiled = build_workflow_graph(step_configs)

    with patch(
        "neo_stock_team.engine.graph.run_department",
        side_effect=_make_mock_run_department(step_contents),
    ):
        final_state = await run_workflow_graph(
            compiled,
            run_info=run_info,
            session=db_session,
        )

    # 验证 graph 最终状态
    assert final_state["run"]["status"] != "failed", f"Workflow failed: {final_state['run'].get('failure_reason')}"
    assert final_state["run"]["failure_reason"] is None

    # 验证 step_runtime 全部 completed
    step_runtime = final_state.get("step_runtime") or {}
    assert len(step_runtime) == 2
    for step_id, info in step_runtime.items():
        assert info["status"] == "completed", f"step {step_id!r} status={info['status']}"

    # 验证 step_runs 写入 DB
    step_runs = await list_step_runs(db_session, workflow_run_id)
    assert len(step_runs) == 2
    for sr in step_runs:
        assert sr.status == "completed"
        assert sr.step_id in ("data_research", "analysis")

    # 验证 result_docs 写入 DB（两个 step 各一条 final_result）
    stmt = select(ResultDoc).where(ResultDoc.workflow_run_id == workflow_run_id)
    result = await db_session.execute(stmt)
    docs = list(result.scalars().all())
    final_docs = [d for d in docs if d.doc_type == "final_result"]
    assert len(final_docs) == 2

    # 验证 upstream_results 包含两个 step 的结果包
    upstream = final_state.get("upstream_results") or {}
    assert "data_research" in upstream
    assert "analysis" in upstream
    assert upstream["data_research"][-1]["final_result"] == step_contents["data_research"]
    assert upstream["analysis"][-1]["final_result"] == step_contents["analysis"]


@pytest.mark.asyncio
async def test_e2e_result_content_matches_api(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    workflow_run_record: tuple[str, str],
):
    """final_result 内容应与 API 返回的 result_docs 一致。"""
    wf_id, workflow_run_id = workflow_run_record

    expected_analysis = "完整分析报告：贵州茅台投资价值评估。综合评级：推荐。"

    workflow = await get_workflow(db_session, wf_id)
    assert workflow is not None
    step_configs = [StepConfig.model_validate(s) for s in (workflow.steps or [])]

    run_info: RunInfo = {
        "workflow_run_id": workflow_run_id,
        "workflow_id": wf_id,
        "status": "running",
        "user_input": "分析贵州茅台 600519",
        "config_snapshot_hash": "test_hash_2",
        "failure_reason": None,
    }

    compiled = build_workflow_graph(step_configs)

    with patch(
        "neo_stock_team.engine.graph.run_department",
        side_effect=_make_mock_run_department({"analysis": expected_analysis}),
    ):
        await run_workflow_graph(compiled, run_info=run_info, session=db_session)

    # 通过 API 查询 result_docs
    resp = await client.get(
        f"/api/workflows/runs/{workflow_run_id}/docs",
        headers=auth_headers,
    )
    assert resp.status_code == 200
    docs = resp.json()
    analysis_doc = next((d for d in docs if d.get("step_id") == "analysis"), None)

    # 如果 result_docs 返回中没有 step_id 字段，通过 content 匹配
    if analysis_doc is None:
        # 通过内容匹配
        matching = [d for d in docs if expected_analysis in (d.get("content") or "")]
        assert len(matching) >= 1, f"未找到包含预期内容的文档，实际 docs={docs}"
    else:
        assert analysis_doc.get("content") == expected_analysis


@pytest.mark.asyncio
async def test_e2e_config_snapshot_not_empty(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    workflow_run_record: tuple[str, str],
):
    """WorkflowRun 执行前由 executor 填充 config_snapshot_json（此处验证字段非空的 API 响应）。

    注：本测试仅验证 WorkflowRun API 返回的 status，config_snapshot 由 executor 在
    正式运行时写入，E2E 测试中跳过 executor 故不验证 snapshot 内容。
    """
    wf_id, workflow_run_id = workflow_run_record

    resp = await client.get(
        f"/api/workflows/runs/{workflow_run_id}",
        headers=auth_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["id"] == workflow_run_id
    assert data["workflow_id"] == wf_id
    assert data["status"] in ("pending", "running", "completed")


@pytest.mark.asyncio
async def test_e2e_step_runs_order(
    db_session: AsyncSession,
    workflow_run_record: tuple[str, str],
):
    """线性 DAG 的 step_runs 应按 data_research → analysis 顺序创建。"""
    wf_id, workflow_run_id = workflow_run_record

    workflow = await get_workflow(db_session, wf_id)
    assert workflow is not None
    step_configs = [StepConfig.model_validate(s) for s in (workflow.steps or [])]

    run_info: RunInfo = {
        "workflow_run_id": workflow_run_id,
        "workflow_id": wf_id,
        "status": "running",
        "user_input": "测试输入",
        "config_snapshot_hash": "order_test",
        "failure_reason": None,
    }

    compiled = build_workflow_graph(step_configs)

    with patch(
        "neo_stock_team.engine.graph.run_department",
        side_effect=_make_mock_run_department(),
    ):
        await run_workflow_graph(compiled, run_info=run_info, session=db_session)

    step_runs = await list_step_runs(db_session, workflow_run_id)
    step_ids = [sr.step_id for sr in step_runs]

    # 由于线性依赖，data_research 必须先于 analysis 创建
    assert step_ids.index("data_research") < step_ids.index("analysis")
