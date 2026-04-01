"""Workflow 运行管理 API。

设计文档 §14, M6.6, M6.8, M6.9。
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.engine.events import event_bus
from neo_stock_team.engine.executor import cancel_run, execute_workflow
from neo_stock_team.models.user import User
from neo_stock_team.repositories.result import list_result_docs
from neo_stock_team.repositories.run import (
    create_workflow_run,
    get_workflow_run,
    list_step_runs,
    list_workflow_runs,
    update_run_status,
)
from neo_stock_team.repositories.workflow import get_workflow
from neo_stock_team.schemas.run import (
    ResultDocResponse,
    StepRunResponse,
    WorkflowRunCreate,
    WorkflowRunDetail,
    WorkflowRunResponse,
)

router = APIRouter(prefix="/api/workflows", tags=["runs"])


@router.post("/{workflow_id}/run", status_code=status.HTTP_202_ACCEPTED)
async def start_run(
    workflow_id: str,
    body: WorkflowRunCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> dict[str, str]:
    """启动 Workflow 运行。立即返回 workflow_run_id，执行在后台异步进行。"""
    owner_id = None if current_user.role == "admin" else current_user.id
    wf = await get_workflow(session, workflow_id, owner_id=owner_id)
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow 不存在")

    workflow_run_id = str(uuid.uuid4())
    await create_workflow_run(
        session,
        id=workflow_run_id,
        workflow_id=workflow_id,
        user_id=current_user.id,
        user_input=body.user_input,
        status="pending",
        thread_id=workflow_run_id,
    )

    # 后台异步启动，不阻塞响应
    asyncio.create_task(
        execute_workflow(
            workflow_run_id=workflow_run_id,
            workflow_id=workflow_id,
            user_input=body.user_input,
            user_id=current_user.id,
        )
    )

    return {"workflow_run_id": workflow_run_id}


@router.get("/runs", response_model=list[WorkflowRunResponse])
async def list_runs(
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> Any:
    """列出运行历史（按创建时间倒序）。Admin 可查看所有，Member 只查看自己的。"""
    user_id = None if current_user.role == "admin" else current_user.id
    return await list_workflow_runs(session, user_id=user_id, offset=offset, limit=limit)


@router.get("/runs/{workflow_run_id}", response_model=WorkflowRunDetail)
async def get_run(
    workflow_run_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> Any:
    """查询运行状态和配置快照。"""
    run = await get_workflow_run(session, workflow_run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="运行记录不存在")
    if current_user.role != "admin" and run.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权访问")
    return run


@router.get("/runs/{workflow_run_id}/steps", response_model=list[StepRunResponse])
async def get_run_steps(
    workflow_run_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> Any:
    """查询运行的所有 step 记录。"""
    run = await get_workflow_run(session, workflow_run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="运行记录不存在")
    if current_user.role != "admin" and run.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权访问")
    return await list_step_runs(session, workflow_run_id)


@router.get("/runs/{workflow_run_id}/docs", response_model=list[ResultDocResponse])
async def get_run_docs(
    workflow_run_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> Any:
    """查询运行产生的所有结果文档。"""
    run = await get_workflow_run(session, workflow_run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="运行记录不存在")
    if current_user.role != "admin" and run.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权访问")
    return await list_result_docs(session, workflow_run_id)


@router.post("/runs/{workflow_run_id}/cancel", status_code=status.HTTP_200_OK)
async def cancel(
    workflow_run_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> dict[str, str]:
    """取消正在执行的 Workflow 运行。当前 step 完成后停止调度。"""
    run = await get_workflow_run(session, workflow_run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="运行记录不存在")
    if current_user.role != "admin" and run.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权访问")
    if run.status not in ("pending", "running"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"运行状态为 {run.status}，无法取消",
        )

    # 取消后台任务
    cancel_run(workflow_run_id)

    # 更新 DB 状态
    await update_run_status(session, run, status="cancelled", ended_at=datetime.now(UTC))

    # 关闭 SSE 频道
    await event_bus.close_channel(workflow_run_id)

    return {"status": "cancelled"}
