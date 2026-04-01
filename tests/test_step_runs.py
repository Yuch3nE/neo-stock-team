"""step_runs 仓库函数测试（M7.2）。"""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.run import WorkflowRun
from neo_stock_team.repositories.run import (
    create_step_run,
    create_workflow_run,
    list_step_runs,
    update_step_run,
)


@pytest.fixture
async def workflow_run(db_session: AsyncSession) -> WorkflowRun:
    """创建一条 workflow_run 测试记录。"""
    return await create_workflow_run(
        db_session,
        id="wr-step-test-1",
        workflow_id="wf-step-test-1",
        user_id="user-step-test-1",
        user_input="test input",
        status="running",
        thread_id="wr-step-test-1",
    )


@pytest.mark.asyncio
async def test_create_step_run(db_session: AsyncSession, workflow_run: WorkflowRun) -> None:
    """create_step_run 应在 DB 创建记录并返回正确字段。"""
    step_run = await create_step_run(
        db_session,
        workflow_run_id=workflow_run.id,
        step_id="step-a",
        department_id="dept-1",
        agent_id=None,
        work_mode="sequential",
        status="running",
        current_phase="collaboration",
        started_at=datetime.now(UTC),
    )

    assert step_run.id is not None
    assert step_run.workflow_run_id == workflow_run.id
    assert step_run.step_id == "step-a"
    assert step_run.department_id == "dept-1"
    assert step_run.work_mode == "sequential"
    assert step_run.status == "running"
    assert step_run.current_phase == "collaboration"


@pytest.mark.asyncio
async def test_update_step_run(db_session: AsyncSession, workflow_run: WorkflowRun) -> None:
    """update_step_run 应更新指定字段并返回更新后的记录。"""
    step_run = await create_step_run(
        db_session,
        workflow_run_id=workflow_run.id,
        step_id="step-b",
        department_id="dept-1",
        status="running",
        current_phase="collaboration",
        started_at=datetime.now(UTC),
    )

    updated = await update_step_run(
        db_session,
        step_run,
        status="completed",
        current_phase="completed",
        ended_at=datetime.now(UTC),
    )

    assert updated.status == "completed"
    assert updated.current_phase == "completed"
    assert updated.ended_at is not None


@pytest.mark.asyncio
async def test_list_step_runs(db_session: AsyncSession, workflow_run: WorkflowRun) -> None:
    """list_step_runs 应返回属于指定运行的所有 step 记录。"""
    await create_step_run(
        db_session,
        workflow_run_id=workflow_run.id,
        step_id="step-x",
        department_id="dept-x",
        status="running",
        started_at=datetime.now(UTC),
    )
    await create_step_run(
        db_session,
        workflow_run_id=workflow_run.id,
        step_id="step-y",
        department_id="dept-y",
        status="completed",
        started_at=datetime.now(UTC),
    )

    steps = await list_step_runs(db_session, workflow_run.id)
    step_ids = {s.step_id for s in steps}
    assert "step-x" in step_ids
    assert "step-y" in step_ids


@pytest.mark.asyncio
async def test_step_run_agent_id(db_session: AsyncSession, workflow_run: WorkflowRun) -> None:
    """agent step 时 agent_id 和 work_mode 应正确存储。"""
    step_run = await create_step_run(
        db_session,
        workflow_run_id=workflow_run.id,
        step_id="step-agent",
        department_id="__auto_dept_agent-1",
        agent_id="agent-1",
        work_mode=None,
        status="running",
        started_at=datetime.now(UTC),
    )

    assert step_run.agent_id == "agent-1"
    assert step_run.work_mode is None
