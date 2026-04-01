"""E2E 并行 DAG 测试（M10.4）

测试策略：
- 使用 4-step 钻石型 DAG：root → {branch_a, branch_b} → merge
- mock run_department 记录调用顺序和 upstream_results
- 验证两个并行分支都被执行，且 merge step 收到两者的结果
- DB repo 函数通过 fixture patch，避免并发共享 AsyncSession 导致 ResourceClosedError
  （参照 test_workflow_graph.py 中 _mock_m7_repo_calls 的模式）
"""
from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from neo_stock_team.engine.graph import build_workflow_graph, run_workflow_graph
from neo_stock_team.engine.state import RunInfo
from neo_stock_team.engine.types import DepartmentResultPackage
from neo_stock_team.schemas.workflow import StepConfig


# ---------------------------------------------------------------------------
# 4-step 钻石型 DAG 配置
#
#   root ──┐
#          ├──> branch_a ──┐
#          └──> branch_b ──┼──> merge
# ---------------------------------------------------------------------------

_DIAMOND_STEPS = [
    StepConfig.model_validate({"id": "root",     "agent": "ag_root",     "depends_on": []}),
    StepConfig.model_validate({"id": "branch_a", "agent": "ag_branch_a", "depends_on": ["root"]}),
    StepConfig.model_validate({"id": "branch_b", "agent": "ag_branch_b", "depends_on": ["root"]}),
    StepConfig.model_validate({"id": "merge",    "agent": "ag_merge",    "depends_on": ["branch_a", "branch_b"]}),
]


# ---------------------------------------------------------------------------
# Fixtures & Helpers
# ---------------------------------------------------------------------------


@pytest.fixture()
def mock_graph_repos():
    """Patch graph.py 的所有 DB 调用，避免并行分支并发使用同一 AsyncSession。

    并行分支（branch_a / branch_b）在同一 asyncio event loop 中并发执行，
    若共享真实 AsyncSession 并发调用 session.commit()，会触发：
      sqlalchemy.exc.ResourceClosedError: This transaction is closed
    因此将 graph.py 命名空间下的 repo 函数全部 mock 为幂等的 AsyncMock。
    """
    mock_step_run = MagicMock()
    mock_step_run.id = "mocked-step-run-id"
    mock_run_rec = MagicMock()
    mock_doc = MagicMock()
    mock_doc.id = "mocked-doc-id"

    with (
        patch(
            "neo_stock_team.engine.graph.create_step_run",
            new_callable=AsyncMock,
            return_value=mock_step_run,
        ) as mock_csr,
        patch(
            "neo_stock_team.engine.graph.get_workflow_run",
            new_callable=AsyncMock,
            return_value=mock_run_rec,
        ),
        patch(
            "neo_stock_team.engine.graph.update_run_status",
            new_callable=AsyncMock,
            return_value=mock_run_rec,
        ),
        patch(
            "neo_stock_team.engine.graph.update_step_run",
            new_callable=AsyncMock,
            return_value=mock_step_run,
        ),
        patch(
            "neo_stock_team.engine.graph.create_result_doc",
            new_callable=AsyncMock,
            return_value=mock_doc,
        ) as mock_crd,
    ):
        yield {"mock_csr": mock_csr, "mock_crd": mock_crd}


def _make_run_info(
    workflow_run_id: str = "par-run-1",
    workflow_id: str = "par-wf-1",
) -> RunInfo:
    return {
        "workflow_run_id": workflow_run_id,
        "workflow_id": workflow_id,
        "status": "running",
        "user_input": "并行测试",
        "config_snapshot_hash": "parallel_test",
        "failure_reason": None,
    }


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_parallel_branches_both_execute(mock_graph_repos: dict):
    """并行分支 branch_a 和 branch_b 都应被执行。"""
    run_info = _make_run_info()
    compiled = build_workflow_graph(_DIAMOND_STEPS)

    execution_log: list[str] = []

    async def mock_dept(*, step_id: str, **kwargs: Any) -> DepartmentResultPackage:
        execution_log.append(step_id)
        return DepartmentResultPackage(
            department_id=f"__auto_dept_{step_id}",
            step_id=step_id,
            final_result=f"[{step_id}] 执行结果",
            data_attachments=None,
            completed_at=datetime.now(UTC).isoformat(),
        )

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_dept):
        final_state = await run_workflow_graph(
            compiled, run_info=run_info, session=MagicMock()
        )

    # 所有 4 个 step 都应被执行
    assert set(execution_log) == {"root", "branch_a", "branch_b", "merge"}

    # graph state 不为 failed
    assert final_state["run"]["status"] != "failed"

    # step_runtime 4 个 step 均 completed
    step_runtime = final_state.get("step_runtime") or {}
    assert len(step_runtime) == 4
    for step_id, info in step_runtime.items():
        assert info["status"] == "completed", f"step {step_id!r} status={info['status']}"


@pytest.mark.asyncio
async def test_merge_receives_both_upstream_results(mock_graph_repos: dict):
    """merge step 的 upstream_results 应同时包含 branch_a 和 branch_b 的结果。"""
    run_info = _make_run_info()
    compiled = build_workflow_graph(_DIAMOND_STEPS)

    merge_upstream: dict = {}

    async def mock_dept(
        *, step_id: str, upstream_results: dict | None = None, **kwargs: Any
    ) -> DepartmentResultPackage:
        if step_id == "merge":
            merge_upstream.update(upstream_results or {})
        return DepartmentResultPackage(
            department_id=f"__auto_dept_{step_id}",
            step_id=step_id,
            final_result=f"[{step_id}] 结果",
            data_attachments=None,
            completed_at=datetime.now(UTC).isoformat(),
        )

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_dept):
        await run_workflow_graph(compiled, run_info=run_info, session=MagicMock())

    # merge step 应同时收到 branch_a 和 branch_b 的结果
    assert "branch_a" in merge_upstream, f"merge 未收到 branch_a 结果，upstream={set(merge_upstream.keys())}"
    assert "branch_b" in merge_upstream, f"merge 未收到 branch_b 结果，upstream={set(merge_upstream.keys())}"

    assert merge_upstream["branch_a"]["final_result"] == "[branch_a] 结果"
    assert merge_upstream["branch_b"]["final_result"] == "[branch_b] 结果"


@pytest.mark.asyncio
async def test_create_result_doc_called_for_all_steps(mock_graph_repos: dict):
    """每个 step 完成后 create_result_doc 应被调用，钻石 DAG 共 4 次。"""
    run_info = _make_run_info()
    compiled = build_workflow_graph(_DIAMOND_STEPS)

    merge_content = "[merge] 综合分析：结合两路分支结果，形成最终结论。"

    async def mock_dept(*, step_id: str, **kwargs: Any) -> DepartmentResultPackage:
        content = merge_content if step_id == "merge" else f"[{step_id}] 结果"
        return DepartmentResultPackage(
            department_id=f"__auto_dept_{step_id}",
            step_id=step_id,
            final_result=content,
            data_attachments=None,
            completed_at=datetime.now(UTC).isoformat(),
        )

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_dept):
        await run_workflow_graph(compiled, run_info=run_info, session=MagicMock())

    # 4 个 step 各触发一次 create_result_doc
    mock_crd = mock_graph_repos["mock_crd"]
    assert mock_crd.call_count == 4, f"create_result_doc 应被调用 4 次，实际 {mock_crd.call_count} 次"

    # 验证 merge step 的 final_result 内容作为参数传入
    all_calls_content = [call.kwargs.get("content", "") for call in mock_crd.call_args_list]
    assert merge_content in all_calls_content, "未找到 merge step 的 final_result 内容"


@pytest.mark.asyncio
async def test_step_runs_created_for_all_diamond_steps(mock_graph_repos: dict):
    """钻石 DAG 4 个 step 应各自触发 create_step_run，step_runtime 全部 completed。"""
    run_info = _make_run_info()
    compiled = build_workflow_graph(_DIAMOND_STEPS)

    async def mock_dept(*, step_id: str, **kwargs: Any) -> DepartmentResultPackage:
        return DepartmentResultPackage(
            department_id=f"__auto_dept_{step_id}",
            step_id=step_id,
            final_result=f"[{step_id}] ok",
            data_attachments=None,
            completed_at=datetime.now(UTC).isoformat(),
        )

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_dept):
        final_state = await run_workflow_graph(
            compiled, run_info=run_info, session=MagicMock()
        )

    # create_step_run 应被调用 4 次（每个 step 一次）
    mock_csr = mock_graph_repos["mock_csr"]
    assert mock_csr.call_count == 4, f"create_step_run 应被调用 4 次，实际 {mock_csr.call_count} 次"

    # step_runtime 应包含所有 4 个 step，且全部 completed
    step_runtime = final_state.get("step_runtime") or {}
    assert set(step_runtime.keys()) == {"root", "branch_a", "branch_b", "merge"}
    for sid, info in step_runtime.items():
        assert info["status"] == "completed", f"step {sid!r} status={info['status']}"


@pytest.mark.asyncio
async def test_parallel_branches_state_reducer_merges_correctly(mock_graph_repos: dict):
    """验证并行分支写入的 upstream_results 通过 reducer 正确合并。"""
    run_info = _make_run_info()
    compiled = build_workflow_graph(_DIAMOND_STEPS)

    async def mock_dept(*, step_id: str, **kwargs: Any) -> DepartmentResultPackage:
        return DepartmentResultPackage(
            department_id=f"__auto_dept_{step_id}",
            step_id=step_id,
            final_result=f"[{step_id}] 分支结果",
            data_attachments=None,
            completed_at=datetime.now(UTC).isoformat(),
        )

    with patch("neo_stock_team.engine.graph.run_department", side_effect=mock_dept):
        final_state = await run_workflow_graph(
            compiled, run_info=run_info, session=MagicMock()
        )

    upstream = final_state.get("upstream_results") or {}

    # 所有 4 个 step 的结果都应在 upstream_results 中
    for step_id in ("root", "branch_a", "branch_b", "merge"):
        assert step_id in upstream, f"upstream_results 缺少 {step_id!r}"
        assert len(upstream[step_id]) >= 1
        assert upstream[step_id][-1]["step_id"] == step_id
