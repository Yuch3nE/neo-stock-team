"""
tests/test_topology.py — topology 工具函数单元测试。
"""
from __future__ import annotations

import pytest

from neo_stock_team.engine.state import StepRuntimeInfo, TopologyInfo, WorkflowState
from neo_stock_team.engine.topology import (
    compute_latest_upstream_results,
    find_ready_steps,
    find_terminal_steps,
    parse_topology,
    topological_sort,
    validate_dag,
)
from neo_stock_team.schemas.workflow import StepConfig

# ---------------------------------------------------------------------------
# Fixtures / helpers
# ---------------------------------------------------------------------------


def _make_step(step_id: str, *, agent: str | None = None, depends_on: list[str] | None = None) -> StepConfig:
    return StepConfig(
        id=step_id,
        agent=agent or f"agent_{step_id}",
        department=None,
        depends_on=depends_on or [],
    )


def _runtime(step_id: str, status: str = "pending") -> StepRuntimeInfo:
    return StepRuntimeInfo(
        step_id=step_id,
        department_id=f"__auto_dept_{step_id}",
        agent_id=step_id,
        work_mode=None,
        on_failure="fail_workflow",
        status=status,  # type: ignore[arg-type]
        started_at=None,
        ended_at=None,
    )


# ---------------------------------------------------------------------------
# parse_topology
# ---------------------------------------------------------------------------


class TestParseTopology:
    def test_linear_chain(self) -> None:
        steps = [
            _make_step("a"),
            _make_step("b", depends_on=["a"]),
            _make_step("c", depends_on=["b"]),
        ]
        topo = parse_topology(steps)
        assert topo["steps"] == ["a", "b", "c"]
        assert topo["dependencies"] == {"a": [], "b": ["a"], "c": ["b"]}

    def test_parallel_branches(self) -> None:
        steps = [
            _make_step("a"),
            _make_step("b", depends_on=["a"]),
            _make_step("c", depends_on=["a"]),
            _make_step("d", depends_on=["b", "c"]),
        ]
        topo = parse_topology(steps)
        assert topo["steps"] == ["a", "b", "c", "d"]
        assert set(topo["dependencies"]["d"]) == {"b", "c"}

    def test_no_dependencies(self) -> None:
        steps = [_make_step("a")]
        topo = parse_topology(steps)
        assert topo["dependencies"]["a"] == []


# ---------------------------------------------------------------------------
# validate_dag
# ---------------------------------------------------------------------------


class TestValidateDag:
    def test_valid_linear(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c"],
            "dependencies": {"a": [], "b": ["a"], "c": ["b"]},
        }
        validate_dag(topo)  # should not raise

    def test_valid_parallel(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c", "d"],
            "dependencies": {"a": [], "b": ["a"], "c": ["a"], "d": ["b", "c"]},
        }
        validate_dag(topo)  # should not raise

    def test_missing_dependency(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b"],
            "dependencies": {"a": [], "b": ["nonexistent"]},
        }
        with pytest.raises(ValueError, match="nonexistent"):
            validate_dag(topo)

    def test_direct_cycle(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b"],
            "dependencies": {"a": ["b"], "b": ["a"]},
        }
        with pytest.raises(ValueError, match="环路"):
            validate_dag(topo)

    def test_indirect_cycle(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c"],
            "dependencies": {"a": ["c"], "b": ["a"], "c": ["b"]},
        }
        with pytest.raises(ValueError, match="环路"):
            validate_dag(topo)


# ---------------------------------------------------------------------------
# topological_sort
# ---------------------------------------------------------------------------


class TestTopologicalSort:
    def test_linear(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c"],
            "dependencies": {"a": [], "b": ["a"], "c": ["b"]},
        }
        order = topological_sort(topo)
        assert order.index("a") < order.index("b") < order.index("c")

    def test_parallel_respects_deps(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c", "d"],
            "dependencies": {"a": [], "b": ["a"], "c": ["a"], "d": ["b", "c"]},
        }
        order = topological_sort(topo)
        assert order.index("a") < order.index("b")
        assert order.index("a") < order.index("c")
        assert order.index("b") < order.index("d")
        assert order.index("c") < order.index("d")

    def test_single_step(self) -> None:
        topo: TopologyInfo = {"steps": ["only"], "dependencies": {"only": []}}
        assert topological_sort(topo) == ["only"]


# ---------------------------------------------------------------------------
# find_ready_steps
# ---------------------------------------------------------------------------


class TestFindReadySteps:
    def test_first_step_no_deps_is_ready(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b"],
            "dependencies": {"a": [], "b": ["a"]},
        }
        # No step_runtime at all → a is ready
        ready = find_ready_steps(topo, {})
        assert ready == ["a"]

    def test_second_step_ready_after_first_complete(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b"],
            "dependencies": {"a": [], "b": ["a"]},
        }
        runtime = {"a": _runtime("a", "completed")}
        ready = find_ready_steps(topo, runtime)
        assert ready == ["b"]

    def test_parallel_both_ready_after_root_complete(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c"],
            "dependencies": {"a": [], "b": ["a"], "c": ["a"]},
        }
        runtime = {"a": _runtime("a", "completed")}
        ready = find_ready_steps(topo, runtime)
        assert set(ready) == {"b", "c"}

    def test_convergent_step_not_ready_until_both_upstream_complete(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c", "d"],
            "dependencies": {"a": [], "b": ["a"], "c": ["a"], "d": ["b", "c"]},
        }
        runtime = {
            "a": _runtime("a", "completed"),
            "b": _runtime("b", "completed"),
            # c still pending
        }
        ready = find_ready_steps(topo, runtime)
        assert "d" not in ready
        assert "c" in ready

    def test_convergent_ready_after_all_upstream(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c", "d"],
            "dependencies": {"a": [], "b": ["a"], "c": ["a"], "d": ["b", "c"]},
        }
        runtime = {
            "a": _runtime("a", "completed"),
            "b": _runtime("b", "completed"),
            "c": _runtime("c", "completed"),
        }
        ready = find_ready_steps(topo, runtime)
        assert ready == ["d"]

    def test_skipped_counts_as_completed_for_downstream(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b"],
            "dependencies": {"a": [], "b": ["a"]},
        }
        runtime = {"a": _runtime("a", "skipped")}
        ready = find_ready_steps(topo, runtime)
        assert ready == ["b"]

    def test_running_step_not_in_ready(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a"],
            "dependencies": {"a": []},
        }
        runtime = {"a": _runtime("a", "running")}
        ready = find_ready_steps(topo, runtime)
        assert ready == []

    def test_all_done_returns_empty(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b"],
            "dependencies": {"a": [], "b": ["a"]},
        }
        runtime = {"a": _runtime("a", "completed"), "b": _runtime("b", "completed")}
        ready = find_ready_steps(topo, runtime)
        assert ready == []


# ---------------------------------------------------------------------------
# find_terminal_steps
# ---------------------------------------------------------------------------


class TestFindTerminalSteps:
    def test_single_terminal(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c"],
            "dependencies": {"a": [], "b": ["a"], "c": ["b"]},
        }
        assert find_terminal_steps(topo) == ["c"]

    def test_multi_terminal(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c"],
            "dependencies": {"a": [], "b": ["a"], "c": ["a"]},
        }
        terminals = find_terminal_steps(topo)
        assert set(terminals) == {"b", "c"}

    def test_convergent_single_terminal(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "b", "c", "d"],
            "dependencies": {"a": [], "b": ["a"], "c": ["a"], "d": ["b", "c"]},
        }
        assert find_terminal_steps(topo) == ["d"]

    def test_isolated_single_step(self) -> None:
        topo: TopologyInfo = {"steps": ["only"], "dependencies": {"only": []}}
        assert find_terminal_steps(topo) == ["only"]

    def test_sorted_alphabetically(self) -> None:
        topo: TopologyInfo = {
            "steps": ["a", "z", "m"],
            "dependencies": {"a": [], "z": [], "m": []},
        }
        terminals = find_terminal_steps(topo)
        assert terminals == sorted(terminals)


# ---------------------------------------------------------------------------
# compute_latest_upstream_results
# ---------------------------------------------------------------------------


class TestComputeLatestUpstreamResults:
    def _make_pkg(self, step_id: str, version: int = 1):
        from neo_stock_team.engine.types import DepartmentResultPackage
        return DepartmentResultPackage(
            department_id=f"dept_{step_id}",
            step_id=step_id,
            final_result=f"result_{step_id}_v{version}",
            data_attachments=None,
            completed_at="2026-01-01T00:00:00+00:00",
        )

    def test_extracts_latest_for_direct_upstream(self) -> None:
        pkg_v1 = self._make_pkg("a", 1)
        pkg_v2 = self._make_pkg("a", 2)
        state: WorkflowState = {
            "run": {
                "workflow_run_id": "run1",
                "workflow_id": "wf1",
                "status": "running",
                "user_input": "hello",
                "config_snapshot_hash": "abc",
                "failure_reason": None,
            },
            "topology": {
                "steps": ["a", "b"],
                "dependencies": {"a": [], "b": ["a"]},
            },
            "upstream_results": {"a": [pkg_v1, pkg_v2]},
            "step_runtime": {},
        }
        result = compute_latest_upstream_results(state, "b")
        assert result["a"]["final_result"] == "result_a_v2"

    def test_no_deps_returns_empty(self) -> None:
        state: WorkflowState = {
            "run": {
                "workflow_run_id": "run1",
                "workflow_id": "wf1",
                "status": "running",
                "user_input": "hello",
                "config_snapshot_hash": "abc",
                "failure_reason": None,
            },
            "topology": {
                "steps": ["a"],
                "dependencies": {"a": []},
            },
            "upstream_results": {},
            "step_runtime": {},
        }
        result = compute_latest_upstream_results(state, "a")
        assert result == {}

    def test_multi_upstream(self) -> None:
        pkg_b = self._make_pkg("b")
        pkg_c = self._make_pkg("c")
        state: WorkflowState = {
            "run": {
                "workflow_run_id": "run1",
                "workflow_id": "wf1",
                "status": "running",
                "user_input": "hello",
                "config_snapshot_hash": "abc",
                "failure_reason": None,
            },
            "topology": {
                "steps": ["b", "c", "d"],
                "dependencies": {"b": [], "c": [], "d": ["b", "c"]},
            },
            "upstream_results": {"b": [pkg_b], "c": [pkg_c]},
            "step_runtime": {},
        }
        result = compute_latest_upstream_results(state, "d")
        assert result["b"]["final_result"] == "result_b_v1"
        assert result["c"]["final_result"] == "result_c_v1"

    def test_missing_upstream_package_skipped(self) -> None:
        state: WorkflowState = {
            "run": {
                "workflow_run_id": "run1",
                "workflow_id": "wf1",
                "status": "running",
                "user_input": "hello",
                "config_snapshot_hash": "abc",
                "failure_reason": None,
            },
            "topology": {
                "steps": ["a", "b"],
                "dependencies": {"a": [], "b": ["a"]},
            },
            "upstream_results": {},  # a has no results yet
            "step_runtime": {},
        }
        result = compute_latest_upstream_results(state, "b")
        assert result == {}
