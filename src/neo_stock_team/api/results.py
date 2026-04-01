"""结果文档查询 API。

设计文档 §14, M7.6。
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.models.user import User
from neo_stock_team.repositories.result import get_result_doc
from neo_stock_team.repositories.run import get_workflow_run
from neo_stock_team.schemas.run import ResultDocResponse

router = APIRouter(prefix="/api/result-docs", tags=["result-docs"])


@router.get("/{doc_id}", response_model=ResultDocResponse)
async def get_doc(
    doc_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> Any:
    """查询单个结果文档正文。权限通过文档所属运行的 owner 校验。"""
    doc = await get_result_doc(session, doc_id)
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="文档不存在")

    run = await get_workflow_run(session, doc.workflow_run_id)
    if run is None or (current_user.role != "admin" and run.user_id != current_user.id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权访问")

    return doc
