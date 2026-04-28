"""E2E 后端测试 — Happy Path（M10.2）

测试策略：
- 通过 YAML import API 导入示例配置（seed data 在 db_session 的嵌套事务中）
- mock run_department，返回确定性 DepartmentResultPackage
- 直接调用 run_workflow_graph（跳过 execute_workflow，避免 async_session_factory 差异）
- 通过 db_session 查询验证四张表的数据完整性
"""
from __future__ import annotations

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
from neo_stock_team.models.result import ResultDoc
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
        excluded_tool_sources: list[dict] | None = None,
        session: AsyncSession,
        event_emitter=None,
        mcp_client=None,
        workflow_started_at: str | None = None,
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


def _make_mock_run_collector(content: str | None = None):
    async def _mock(*, collector, step_id: str, user_input: str | None = None, **kwargs) -> DepartmentResultPackage:
        final_result = content or f"[mock] collector={collector.id} step={step_id} user_input={user_input}"
        return DepartmentResultPackage(
            department_id="__collector__",
            step_id=step_id,
            final_result=final_result,
            data_attachments=[
                {
                    "id": "collector-attachment-1",
                    "type": "json",
                    "title": "前置采集数据",
                    "content": '{"symbol":"600519","source":"collector"}',
                }
            ],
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
    assert len(result["agents"]) == 2
    assert len(result["departments"]) == 1
    assert len(result["collectors"]) == 1

    # 验证 Agent 可通过 API 查到
    resp = await client.get("/api/agents", headers=auth_headers)
    agent_ids = {a["id"] for a in resp.json()}
    assert "fundamental_analyst" in agent_ids
    assert "research_manager" in agent_ids

    resp = await client.get("/api/collectors", headers=auth_headers)
    assert resp.status_code == 200
    collector_ids = {item["id"] for item in resp.json()}
    assert "market_collector" in collector_ids

    # 验证 Workflow 可查到
    wf_id = result["workflow"]["id"]
    resp = await client.get(f"/api/workflows/{wf_id}", headers=auth_headers)
    assert resp.status_code == 200
    wf = resp.json()
    assert len(wf["steps"]) == 1
    assert wf["collector_id"] == "market_collector"


@pytest.mark.asyncio
async def test_topology_includes_hidden_collector_when_workflow_bound(
    client: AsyncClient,
    auth_headers: dict[str, str],
    imported_workflow: dict,
):
    wf_id = imported_workflow["workflow"]["id"]

    resp = await client.get(f"/api/workflows/{wf_id}/topology", headers=auth_headers)
    assert resp.status_code == 200
    payload = resp.json()
    assert "__collector__" in payload["steps"]
    assert "__collector__" in payload["dependencies"]["analysis"]


@pytest.mark.asyncio
async def test_e2e_happy_path(
    db_session: AsyncSession,
    workflow_run_record: tuple[str, str],
):
    """挂载 Collector 的 Workflow 执行：先跑隐藏 __collector__，再跑分析 step。"""
    wf_id, workflow_run_id = workflow_run_record

    collector_content = "Collector 已完成市场与财务数据预采集。"
    analysis_content = "贵州茅台基本面优秀。护城河宽广，财务健康，估值合理。投资评级：推荐。"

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

    compiled = build_workflow_graph(step_configs, collector_id=workflow.collector_id)

    with patch(
        "neo_stock_team.engine.graph.run_department",
        side_effect=_make_mock_run_department({"analysis": analysis_content}),
    ), patch(
        "neo_stock_team.engine.graph.run_collector",
        side_effect=_make_mock_run_collector(collector_content),
    ):
        final_state = await run_workflow_graph(
            compiled,
            run_info=run_info,
            session=db_session,
        )

    # 验证 graph 最终状态
    assert final_state["run"]["status"] != "failed", (
        f"Workflow failed: {final_state['run'].get('failure_reason')}"
    )
    assert final_state["run"]["failure_reason"] is None

    # 验证 step_runtime 全部 completed
    step_runtime = final_state.get("step_runtime") or {}
    assert len(step_runtime) == 2
    for step_id, info in step_runtime.items():
        assert info["status"] == "completed", f"step {step_id!r} status={info['status']}"
    assert "__collector__" in step_runtime
    assert "analysis" in step_runtime

    # 验证 step_runs 写入 DB
    step_runs = await list_step_runs(db_session, workflow_run_id)
    assert len(step_runs) == 2
    assert [sr.step_id for sr in step_runs] == ["__collector__", "analysis"]
    assert step_runs[0].collector_id == "market_collector"
    assert step_runs[1].collector_id is None

    # 验证 result_docs 写入 DB（Collector + analysis 各一条 final_result）
    stmt = select(ResultDoc).where(ResultDoc.workflow_run_id == workflow_run_id)
    result = await db_session.execute(stmt)
    docs = list(result.scalars().all())
    final_docs = [d for d in docs if d.doc_type == "final_result"]
    assert len(final_docs) == 2
    assert any(d.source_type == "collector" for d in final_docs)
    assert any(d.source_type == "department" for d in final_docs)

    # 验证 upstream_results 包含 Collector 与用户 step 的结果包
    upstream = final_state.get("upstream_results") or {}
    assert "__collector__" in upstream
    assert "analysis" in upstream
    assert upstream["__collector__"][-1]["final_result"] == collector_content
    assert upstream["analysis"][-1]["final_result"] == analysis_content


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

    compiled = build_workflow_graph(step_configs, collector_id=workflow.collector_id)

    with patch(
        "neo_stock_team.engine.graph.run_department",
        side_effect=_make_mock_run_department({"analysis": expected_analysis}),
    ), patch(
        "neo_stock_team.engine.graph.run_collector",
        side_effect=_make_mock_run_collector("Collector 摘要"),
    ):
        await run_workflow_graph(compiled, run_info=run_info, session=db_session)

    # 通过 API 查询 result_docs
    resp = await client.get(
        f"/api/workflows/runs/{workflow_run_id}/docs",
        headers=auth_headers,
    )
    assert resp.status_code == 200
    docs = resp.json()
    matching = [d for d in docs if d.get("source_type") == "department" and expected_analysis in (d.get("content") or "")]
    assert len(matching) >= 1, f"未找到包含预期内容的部门文档，实际 docs={docs}"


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
    """挂载 Collector 后，step_runs 应按 __collector__ → analysis 顺序创建。"""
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

    compiled = build_workflow_graph(step_configs, collector_id=workflow.collector_id)

    with patch(
        "neo_stock_team.engine.graph.run_department",
        side_effect=_make_mock_run_department(),
    ), patch(
        "neo_stock_team.engine.graph.run_collector",
        side_effect=_make_mock_run_collector("Collector 排序测试"),
    ):
        await run_workflow_graph(compiled, run_info=run_info, session=db_session)

    step_runs = await list_step_runs(db_session, workflow_run_id)
    step_ids = [sr.step_id for sr in step_runs]

    assert step_ids.index("__collector__") < step_ids.index("analysis")
