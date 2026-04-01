"""result_docs 仓库函数测试（M7.3）。"""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.run import StepRun, WorkflowRun
from neo_stock_team.repositories.result import create_result_doc, get_result_doc, list_result_docs
from neo_stock_team.repositories.run import create_step_run, create_workflow_run


@pytest.fixture
async def workflow_run(db_session: AsyncSession) -> WorkflowRun:
    return await create_workflow_run(
        db_session,
        id="wr-doc-test-1",
        workflow_id="wf-doc-test-1",
        user_id="user-doc-test-1",
        user_input="test",
        status="running",
        thread_id="wr-doc-test-1",
    )


@pytest.fixture
async def step_run(db_session: AsyncSession, workflow_run: WorkflowRun) -> StepRun:
    return await create_step_run(
        db_session,
        workflow_run_id=workflow_run.id,
        step_id="step-doc",
        department_id="dept-doc",
        status="completed",
        started_at=datetime.now(UTC),
    )


@pytest.mark.asyncio
async def test_create_final_result_doc(
    db_session: AsyncSession, workflow_run: WorkflowRun, step_run: StepRun
) -> None:
    """create_result_doc 应创建 final_result 类型文档。"""
    doc = await create_result_doc(
        db_session,
        workflow_run_id=workflow_run.id,
        step_run_id=step_run.id,
        source_type="department",
        source_id="dept-doc",
        doc_type="final_result",
        content="这是最终分析结果",
    )

    assert doc.id is not None
    assert doc.workflow_run_id == workflow_run.id
    assert doc.step_run_id == step_run.id
    assert doc.doc_type == "final_result"
    assert doc.source_type == "department"
    assert doc.content == "这是最终分析结果"


@pytest.mark.asyncio
async def test_create_data_attachment_doc(
    db_session: AsyncSession, workflow_run: WorkflowRun, step_run: StepRun
) -> None:
    """create_result_doc 应创建 data_attachment 类型文档，含 title。"""
    doc = await create_result_doc(
        db_session,
        workflow_run_id=workflow_run.id,
        step_run_id=step_run.id,
        source_type="department",
        source_id="dept-doc",
        doc_type="data_attachment",
        title="财务数据表",
        content='{"revenue": "1200亿"}',
    )

    assert doc.doc_type == "data_attachment"
    assert doc.title == "财务数据表"


@pytest.mark.asyncio
async def test_list_result_docs(
    db_session: AsyncSession, workflow_run: WorkflowRun, step_run: StepRun
) -> None:
    """list_result_docs 应返回属于指定运行的所有文档，按创建时间升序。"""
    await create_result_doc(
        db_session,
        workflow_run_id=workflow_run.id,
        step_run_id=step_run.id,
        source_type="department",
        source_id="dept-doc",
        doc_type="final_result",
        content="result 1",
    )
    await create_result_doc(
        db_session,
        workflow_run_id=workflow_run.id,
        step_run_id=step_run.id,
        source_type="department",
        source_id="dept-doc",
        doc_type="data_attachment",
        title="附件",
        content="attachment data",
    )

    docs = await list_result_docs(db_session, workflow_run.id)
    assert len(docs) >= 2
    doc_types = [d.doc_type for d in docs]
    assert "final_result" in doc_types
    assert "data_attachment" in doc_types


@pytest.mark.asyncio
async def test_get_result_doc(
    db_session: AsyncSession, workflow_run: WorkflowRun, step_run: StepRun
) -> None:
    """get_result_doc 应按 id 返回单个文档。"""
    doc = await create_result_doc(
        db_session,
        workflow_run_id=workflow_run.id,
        step_run_id=step_run.id,
        source_type="department",
        source_id="dept-doc",
        doc_type="final_result",
        content="get test content",
    )

    fetched = await get_result_doc(db_session, doc.id)
    assert fetched is not None
    assert fetched.id == doc.id
    assert fetched.content == "get test content"


@pytest.mark.asyncio
async def test_get_result_doc_not_found(db_session: AsyncSession) -> None:
    """查询不存在的 doc_id 应返回 None。"""
    result = await get_result_doc(db_session, "nonexistent-doc-id")
    assert result is None
