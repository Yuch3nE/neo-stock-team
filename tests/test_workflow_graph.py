"""
tests/test_workflow_graph.py — Workflow DAG graph 集成测试。

测试策略：mock run_department 为确定性返回，不涉及 DB/LLM。
"""
from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from neo_stock_team.engine.graph import (
    build_workflow_graph,
    extract_workflow_output,
    run_workflow_graph,
    snapshot_workflow_config,
)
from neo_stock_team.engine.state import RunInfo, WorkflowState
from neo_stock_team.engine.types import DepartmentResultPackage
from neo_stock_team.schemas.workflow import StepConfig

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_step(
    step_id: str,
    *,
    agent: str | None = None,
    depends_on: list[str] | None = None,
    on_failure: str | None = None,
) -> StepConfig:
    return StepConfig(
        id=step_id,
        agent=agent or f"agent_{step_id}",
        department=None,
        depends_on=depends_on or [],
        on_failure=on_failure,
    )


def _make_pkg(step_id: str, content: str = "") -> DepartmentResultPackage:
    return DepartmentResultPackage(
        department_id=f"__auto_dept_{step_id}",
        step_id=step_id,
        final_result=content or f"result_of_{step_id}",
        data_attachments=None,
        completed_at=datetime.now(UTC).isoformat(),
    )


def _make_run_info(workflow_run_id: str = "run-1", user_input: str = "test input") -> RunInfo:
    return RunInfo(
        workflow_run_id=workflow_run_id,
        workflow_id="wf-1",
        status="running",
        user_input=user_input,
        config_snapshot_hash="abc123",
        failure_reason=None,
        started_at="2026-01-01T00:00:00+00:00",
    )


async def _mock_run_department(
    *,
    department_id: str,
    step_id: str,
    upstream_results: dict[str, Any] | None = None,
    user_input: str | None = None,
    session: Any,
    event_emitter: Any = None,
    mcp_client: Any = None,
    workflow_started_at: str | None = None,
) -> DepartmentResultPackage:
    """Mock run_department：返回包含 step_id 和上游摘要的确定性结果。"""
    upstream_summary = ""
    if upstream_results:
        upstream_summary = "|".join(
            f"{sid}:{pkg['final_result']}"
            for sid, pkg in upstream_results.items()
        )
    content = f"result_of_{step_id}"
    if upstream_summary:
        content += f" (upstream: {upstream_summary})"
    if user_input:
        content += f" (user_input: {user_input})"
    return _make_pkg(step_id, content)


# Mock session (does not need real DB for graph tests)
class _MockSession:
    pass


# ---------------------------------------------------------------------------
# Autouse fixture: 隔离 M7 新增的 DB 调用，保证图测试不依赖真实 DB
# ---------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def _mock_m7_repo_calls():
    """Patch graph.py 中 M7 新增的 repository 调用，使图测试无需真实 DB。"""
    mock_step_run = MagicMock()
    mock_step_run.id = "mocked-step-run-id"

    mock_run_rec = MagicMock()

    mock_doc = MagicMock()
    mock_doc.id = "mocked-doc-id"

    with (
        patch("neo_stock_team.engine.graph.create_step_run", new_callable=AsyncMock, return_value=mock_step_run),
        patch("neo_stock_team.engine.graph.get_workflow_run", new_callable=AsyncMock, return_value=mock_run_rec),
        patch("neo_stock_team.engine.graph.update_run_status", new_callable=AsyncMock, return_value=mock_run_rec),
        patch("neo_stock_team.engine.graph.update_step_run", new_callable=AsyncMock, return_value=mock_step_run),
        patch("neo_stock_team.engine.graph.create_result_doc", new_callable=AsyncMock, return_value=mock_doc),
    ):
        yield


# ---------------------------------------------------------------------------
# Test: 线性 3-step Workflow (M5.5)
# ---------------------------------------------------------------------------


class TestLinearWorkflow:
    @pytest.mark.asyncio
    async def test_3_step_linear_results_flow(self) -> None:
        """A→B→C 线性流程：B 应收到 A 的结果，C 应收到 B 的结果。"""
        steps = [
            _make_step("a"),
            _make_step("b", depends_on=["a"]),
            _make_step("c", depends_on=["b"]),
        ]
        graph = build_workflow_graph(steps)

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=_mock_run_department,
        ):
            final_state = await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        # All steps completed
        runtime = final_state["step_runtime"]
        assert runtime["a"]["status"] == "completed"
        assert runtime["b"]["status"] == "completed"
        assert runtime["c"]["status"] == "completed"

        # Result packages exist for all steps
        ur = final_state["upstream_results"]
        assert "a" in ur
        assert "b" in ur
        assert "c" in ur

        # B's result should mention A's result as upstream
        b_result = ur["b"][0]["final_result"]
        assert "a:" in b_result or "result_of_a" in b_result

        # C's result should mention B's result as upstream
        c_result = ur["c"][0]["final_result"]
        assert "b:" in c_result or "result_of_b" in c_result

    @pytest.mark.asyncio
    async def test_user_input_injected_to_first_step(self) -> None:
        """首个 step 无上游时，user_input 应被传递。"""
        steps = [_make_step("a")]
        graph = build_workflow_graph(steps)
        user_input = "分析贵州茅台股票"

        captured_user_input: list[str | None] = []

        async def capturing_mock(**kwargs: Any) -> DepartmentResultPackage:
            captured_user_input.append(kwargs.get("user_input"))
            return _make_pkg(kwargs["step_id"])

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=capturing_mock,
        ):
            await run_workflow_graph(
                graph,
                run_info=_make_run_info(user_input=user_input),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        assert captured_user_input[0] == user_input

    @pytest.mark.asyncio
    async def test_second_step_receives_no_user_input(self) -> None:
        """第二个 step 有上游，user_input 应为 None。"""
        steps = [
            _make_step("a"),
            _make_step("b", depends_on=["a"]),
        ]
        graph = build_workflow_graph(steps)
        captured: dict[str, str | None] = {}

        async def capturing_mock(**kwargs: Any) -> DepartmentResultPackage:
            captured[kwargs["step_id"]] = kwargs.get("user_input")
            return _make_pkg(kwargs["step_id"])

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=capturing_mock,
        ):
            await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        assert captured["a"] is not None  # first step gets user_input
        assert captured["b"] is None  # second step has upstream, no user_input


# ---------------------------------------------------------------------------
# Test: 并行 2-branch Workflow (M5.6)
# ---------------------------------------------------------------------------


class TestParallelWorkflow:
    @pytest.mark.asyncio
    async def test_parallel_diamond_all_complete(self) -> None:
        """A→B, A→C, B+C→D 的 diamond DAG：B/C 并行，D 汇聚。"""
        steps = [
            _make_step("a"),
            _make_step("b", depends_on=["a"]),
            _make_step("c", depends_on=["a"]),
            _make_step("d", depends_on=["b", "c"]),
        ]
        graph = build_workflow_graph(steps)

        call_order: list[str] = []

        async def order_tracking_mock(**kwargs: Any) -> DepartmentResultPackage:
            call_order.append(kwargs["step_id"])
            return await _mock_run_department(**kwargs)

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=order_tracking_mock,
        ):
            final_state = await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        runtime = final_state["step_runtime"]
        assert runtime["a"]["status"] == "completed"
        assert runtime["b"]["status"] == "completed"
        assert runtime["c"]["status"] == "completed"
        assert runtime["d"]["status"] == "completed"

        # A must be called before B and C
        assert call_order.index("a") < call_order.index("b")
        assert call_order.index("a") < call_order.index("c")
        # D must be called after B and C
        assert call_order.index("b") < call_order.index("d")
        assert call_order.index("c") < call_order.index("d")

    @pytest.mark.asyncio
    async def test_parallel_reducer_merges_results(self) -> None:
        """并行分支结果应通过 reducer 正确合并。"""
        steps = [
            _make_step("a"),
            _make_step("b", depends_on=["a"]),
            _make_step("c", depends_on=["a"]),
        ]
        graph = build_workflow_graph(steps)

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=_mock_run_department,
        ):
            final_state = await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        ur = final_state["upstream_results"]
        # b and c should both have results (parallel branches both executed)
        assert "b" in ur
        assert "c" in ur

    @pytest.mark.asyncio
    async def test_convergent_step_receives_all_upstream(self) -> None:
        """D 应收到 B 和 C 的结果（多上游注入）。"""
        steps = [
            _make_step("a"),
            _make_step("b", depends_on=["a"]),
            _make_step("c", depends_on=["a"]),
            _make_step("d", depends_on=["b", "c"]),
        ]
        graph = build_workflow_graph(steps)
        d_upstream: dict[str, Any] = {}

        async def capturing_mock(**kwargs: Any) -> DepartmentResultPackage:
            if kwargs["step_id"] == "d":
                d_upstream.update(kwargs.get("upstream_results") or {})
            return await _mock_run_department(**kwargs)

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=capturing_mock,
        ):
            await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        assert "b" in d_upstream
        assert "c" in d_upstream


# ---------------------------------------------------------------------------
# Test: on_failure 错误处理
# ---------------------------------------------------------------------------


class TestOnFailure:
    @pytest.mark.asyncio
    async def test_skip_and_continue_injects_placeholder(self) -> None:
        """skip_and_continue：失败 step 注入占位包，下游继续执行。"""
        steps = [
            _make_step("a", on_failure="skip_and_continue"),
            _make_step("b", depends_on=["a"]),
        ]
        graph = build_workflow_graph(steps)

        async def failing_a(**kwargs: Any) -> DepartmentResultPackage:
            if kwargs["step_id"] == "a":
                msg = "模拟失败"
                raise RuntimeError(msg)
            return await _mock_run_department(**kwargs)

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=failing_a,
        ):
            final_state = await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        runtime = final_state["step_runtime"]
        assert runtime["a"]["status"] == "skipped"
        assert runtime["b"]["status"] == "completed"

        # Placeholder was injected for a
        a_result = final_state["upstream_results"]["a"][0]["final_result"]
        assert "失败" in a_result

    @pytest.mark.asyncio
    async def test_fail_workflow_stops_execution(self) -> None:
        """fail_workflow：失败 step 标记 run 为 failed，后续 step 不执行。"""
        steps = [
            _make_step("a", on_failure="fail_workflow"),
            _make_step("b", depends_on=["a"]),
        ]
        graph = build_workflow_graph(steps)
        executed_steps: list[str] = []

        async def failing_a(**kwargs: Any) -> DepartmentResultPackage:
            executed_steps.append(kwargs["step_id"])
            if kwargs["step_id"] == "a":
                msg = "模拟失败"
                raise RuntimeError(msg)
            return await _mock_run_department(**kwargs)

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=failing_a,
        ):
            final_state = await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        assert "b" not in executed_steps
        assert final_state["run"]["status"] == "failed"
        assert final_state["step_runtime"]["a"]["status"] == "failed"


# ---------------------------------------------------------------------------
# Test: Cancelled workflow
# ---------------------------------------------------------------------------


class TestCancelledWorkflow:
    @pytest.mark.asyncio
    async def test_cancelled_status_stops_at_prepare_step(self) -> None:
        """prepare_step 检测 cancelled 状态应立即结束，不派发 exec 节点。"""
        steps = [_make_step("a")]
        graph = build_workflow_graph(steps)
        executed: list[str] = []

        async def tracking_mock(**kwargs: Any) -> DepartmentResultPackage:
            executed.append(kwargs["step_id"])
            return _make_pkg(kwargs["step_id"])

        run_info = _make_run_info()
        run_info["status"] = "cancelled"  # pre-cancelled

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=tracking_mock,
        ):
            await run_workflow_graph(
                graph,
                run_info=run_info,
                session=_MockSession(),  # type: ignore[arg-type]
            )

        assert "a" not in executed


# ---------------------------------------------------------------------------
# Test: Checkpointer state persistence (M5.7)
# ---------------------------------------------------------------------------


class TestCheckpointerPersistence:
    @pytest.mark.asyncio
    async def test_get_state_returns_latest(self) -> None:
        """使用 AsyncSqliteSaver 运行后，get_state 应能查到最新 state。"""
        from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

        steps = [_make_step("a")]
        workflow_run_id = "test-run-persistence"

        async with AsyncSqliteSaver.from_conn_string(":memory:") as checkpointer:
            graph = build_workflow_graph(steps, checkpointer=checkpointer)

            with patch(
                "neo_stock_team.engine.graph.run_department",
                side_effect=_mock_run_department,
            ):
                await run_workflow_graph(
                    graph,
                    run_info=_make_run_info(workflow_run_id=workflow_run_id),
                    session=_MockSession(),  # type: ignore[arg-type]
                )

            # get_state 应返回最新 checkpoint
            from langchain_core.runnables import RunnableConfig
            config: RunnableConfig = {"configurable": {"thread_id": workflow_run_id}}
            state_snapshot = await graph.aget_state(config)
            assert state_snapshot is not None
            saved_state = state_snapshot.values
            assert saved_state["step_runtime"]["a"]["status"] == "completed"


# ---------------------------------------------------------------------------
# Test: Workflow 最终输出 (M5.9)
# ---------------------------------------------------------------------------


class TestWorkflowOutput:
    def test_extract_single_terminal(self) -> None:
        """单个终端 step 的结果应被提取。"""
        pkg = _make_pkg("c", "final answer")
        state: WorkflowState = {
            "run": {
                "workflow_run_id": "run1",
                "workflow_id": "wf1",
                "status": "completed",
                "user_input": "hello",
                "config_snapshot_hash": "abc",
                "failure_reason": None,
            },
            "topology": {
                "steps": ["a", "b", "c"],
                "dependencies": {"a": [], "b": ["a"], "c": ["b"]},
            },
            "upstream_results": {
                "a": [_make_pkg("a")],
                "b": [_make_pkg("b")],
                "c": [pkg],
            },
            "step_runtime": {},
        }
        outputs = extract_workflow_output(state)
        assert len(outputs) == 1
        assert outputs[0]["final_result"] == "final answer"

    def test_extract_multiple_terminals_sorted(self) -> None:
        """多个终端 step 结果应按 step_id 字典序排列。"""
        pkg_b = _make_pkg("b", "answer_b")
        pkg_c = _make_pkg("c", "answer_c")
        state: WorkflowState = {
            "run": {
                "workflow_run_id": "run1",
                "workflow_id": "wf1",
                "status": "completed",
                "user_input": "hello",
                "config_snapshot_hash": "abc",
                "failure_reason": None,
            },
            "topology": {
                "steps": ["a", "b", "c"],
                "dependencies": {"a": [], "b": ["a"], "c": ["a"]},
            },
            "upstream_results": {
                "a": [_make_pkg("a")],
                "b": [pkg_b],
                "c": [pkg_c],
            },
            "step_runtime": {},
        }
        outputs = extract_workflow_output(state)
        assert len(outputs) == 2
        # sorted alphabetically: b before c
        assert outputs[0]["step_id"] == "b"
        assert outputs[1]["step_id"] == "c"

    @pytest.mark.asyncio
    async def test_linear_final_output_is_last_step(self) -> None:
        """线性 Workflow 运行后，最终输出应为最后 step 的结果。"""
        steps = [
            _make_step("a"),
            _make_step("b", depends_on=["a"]),
            _make_step("c", depends_on=["b"]),
        ]
        graph = build_workflow_graph(steps)

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=_mock_run_department,
        ):
            final_state = await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        outputs = extract_workflow_output(final_state)
        assert len(outputs) == 1
        assert outputs[0]["step_id"] == "c"


# ---------------------------------------------------------------------------
# Test: snapshot_workflow_config (M5.8)
# ---------------------------------------------------------------------------


class TestSnapshotConfig:
    def test_returns_dict_and_hash(self) -> None:
        class FakeWorkflow:
            id = "wf1"
            name = "Test"

        config, hash_str = snapshot_workflow_config(FakeWorkflow(), [], [])
        assert isinstance(config, dict)
        assert isinstance(hash_str, str)
        assert len(hash_str) == 16

    def test_same_input_same_hash(self) -> None:
        class FakeWorkflow:
            id = "wf1"
            name = "Test"

        _, h1 = snapshot_workflow_config(FakeWorkflow(), [], [])
        _, h2 = snapshot_workflow_config(FakeWorkflow(), [], [])
        assert h1 == h2

    def test_datetime_fields_are_json_serializable(self) -> None:
        now = datetime(2026, 4, 2, 9, 25, 12, tzinfo=UTC)

        class FakeWorkflow:
            def __init__(self) -> None:
                self.id = "wf1"
                self.name = "Test"
                self.created_at = now
                self.updated_at = now
                self.steps = [{"id": "step-1"}]

        class FakeAgent:
            def __init__(self) -> None:
                self.id = "agent-1"
                self.name = "Agent"
                self.updated_at = now
                self.llm_config_id = None

        config, _ = snapshot_workflow_config(FakeWorkflow(), [FakeAgent()], [])

        assert config["workflow"]["updated_at"] == now.isoformat()
        assert config["agents"]["agent-1"]["updated_at"] == now.isoformat()
        json.dumps(config, sort_keys=True)

    def test_collectors_are_included_in_snapshot(self) -> None:
        class FakeWorkflow:
            id = "wf1"
            name = "Test"
            collector_id = "collector-1"

        class FakeCollector:
            id = "collector-1"
            name = "Market Collector"
            guidance_prompt = "先抓基础数据"

        config, _ = snapshot_workflow_config(FakeWorkflow(), [], [], [FakeCollector()])
        assert "collectors" in config
        assert config["collectors"]["collector-1"]["name"] == "Market Collector"


# ---------------------------------------------------------------------------
# Test: M8.6 failure_reason 写入 state
# ---------------------------------------------------------------------------


class TestFailureReason:
    @pytest.mark.asyncio
    async def test_fail_workflow_writes_failure_reason(self) -> None:
        """fail_workflow 时，final_state['run']['failure_reason'] 应包含异常信息。"""
        steps = [
            _make_step("a", on_failure="fail_workflow"),
        ]
        graph = build_workflow_graph(steps)

        async def explode(**kwargs: Any) -> DepartmentResultPackage:
            raise RuntimeError("模拟 LLM 失败: 429 rate limit")

        with patch(
            "neo_stock_team.engine.graph.run_department",
            side_effect=explode,
        ):
            final_state = await run_workflow_graph(
                graph,
                run_info=_make_run_info(),
                session=_MockSession(),  # type: ignore[arg-type]
            )

        assert final_state["run"]["status"] == "failed"
        reason = final_state["run"].get("failure_reason")
        assert reason is not None
        assert "429" in reason or "模拟" in reason
