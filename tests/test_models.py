"""M1 CRUD 测试 — Agent / Department / Workflow / Observability."""

import uuid

import pytest

from neo_stock_team.db import crud

# ── Agent ─────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_and_get_agent(db_session):
    agent = await crud.create_agent(
        db_session,
        name="分析师",
        role_description="负责数据分析",
        system_prompt="你是一名数据分析师。",
        guidance_prompt="请以数据为依据。",
    )
    assert agent.id is not None
    assert agent.name == "分析师"

    fetched = await crud.get_agent(db_session, agent.id)
    assert fetched is not None
    assert fetched.name == "分析师"


@pytest.mark.asyncio
async def test_list_agents(db_session):
    for i in range(3):
        await crud.create_agent(
            db_session, name=f"agent-{i}", role_description="", system_prompt="", guidance_prompt=""
        )
    agents = await crud.list_agents(db_session, limit=10)
    assert len(agents) == 3


@pytest.mark.asyncio
async def test_update_agent(db_session):
    agent = await crud.create_agent(db_session, name="old", role_description="", system_prompt="", guidance_prompt="")
    updated = await crud.update_agent(db_session, agent, name="new")
    assert updated.name == "new"


@pytest.mark.asyncio
async def test_delete_agent(db_session):
    agent = await crud.create_agent(db_session, name="tmp", role_description="", system_prompt="", guidance_prompt="")
    await crud.delete_agent(db_session, agent)
    assert await crud.get_agent(db_session, agent.id) is None


# ── Department ────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_and_get_department(db_session):
    dept = await crud.create_department(
        db_session,
        name="研究部",
        work_mode="sequential",
        member_agent_ids=["a1", "a2"],
        objective="执行研究任务",
    )
    assert dept.id is not None
    fetched = await crud.get_department(db_session, dept.id)
    assert fetched is not None
    assert fetched.member_agent_ids == ["a1", "a2"]


@pytest.mark.asyncio
async def test_update_department(db_session):
    dept = await crud.create_department(
        db_session, name="old", work_mode="sequential", member_agent_ids=[], objective=""
    )
    updated = await crud.update_department(db_session, dept, work_mode="joint")
    assert updated.work_mode == "joint"


@pytest.mark.asyncio
async def test_delete_department(db_session):
    dept = await crud.create_department(
        db_session, name="tmp", work_mode="sequential", member_agent_ids=[], objective=""
    )
    await crud.delete_department(db_session, dept)
    assert await crud.get_department(db_session, dept.id) is None


# ── Workflow ──────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_and_get_workflow(db_session):
    wf = await crud.create_workflow(
        db_session,
        name="主流程",
        description="端到端研究流程",
        steps_json=[{"id": "s1", "department_id": "d1"}],
        topology_json={"edges": [["s1", "s2"]]},
    )
    assert wf.id is not None
    fetched = await crud.get_workflow(db_session, wf.id)
    assert fetched is not None
    assert fetched.steps_json == [{"id": "s1", "department_id": "d1"}]


@pytest.mark.asyncio
async def test_update_workflow(db_session):
    wf = await crud.create_workflow(
        db_session, name="old", description="", steps_json=[], topology_json={}
    )
    updated = await crud.update_workflow(db_session, wf, name="new")
    assert updated.name == "new"


@pytest.mark.asyncio
async def test_delete_workflow(db_session):
    wf = await crud.create_workflow(
        db_session, name="tmp", description="", steps_json=[], topology_json={}
    )
    await crud.delete_workflow(db_session, wf)
    assert await crud.get_workflow(db_session, wf.id) is None


# ── WorkflowRun + StepRun + ResultDoc ────────────────────────────────────

@pytest.mark.asyncio
async def test_workflow_run_lifecycle(db_session):
    # 先创建 workflow (FK 依赖)
    wf = await crud.create_workflow(
        db_session, name="wf", description="", steps_json=[], topology_json={}
    )
    run = await crud.create_workflow_run(
        db_session,
        thread_id=str(uuid.uuid4()),
        workflow_id=wf.id,
        status="running",
    )
    assert run.id is not None
    fetched = await crud.get_workflow_run(db_session, run.id)
    assert fetched is not None
    assert fetched.status == "running"

    runs = await crud.list_workflow_runs(db_session, workflow_id=wf.id)
    assert len(runs) == 1


@pytest.mark.asyncio
async def test_step_run(db_session):
    wf = await crud.create_workflow(
        db_session, name="wf", description="", steps_json=[], topology_json={}
    )
    run = await crud.create_workflow_run(
        db_session, thread_id=str(uuid.uuid4()), workflow_id=wf.id, status="running"
    )
    step = await crud.create_step_run(
        db_session,
        workflow_run_id=run.id,
        step_id="step-1",
        department_id="dept-1",
        work_mode="sequential",
        status="running",
    )
    assert step.id is not None

    steps = await crud.list_step_runs(db_session, run.id)
    assert len(steps) == 1
    assert steps[0].step_id == "step-1"


@pytest.mark.asyncio
async def test_result_doc(db_session):
    doc = await crud.create_result_doc(
        db_session,
        owner_type="step_run",
        owner_id="sr-1",
        doc_type="analysis",
        title="研究报告",
        summary="摘要",
        content="正文内容",
    )
    assert doc.id is not None

    fetched = await crud.get_result_doc(db_session, doc.id)
    assert fetched is not None
    assert fetched.title == "研究报告"

    docs = await crud.list_result_docs(db_session, owner_type="step_run", owner_id="sr-1")
    assert len(docs) == 1
