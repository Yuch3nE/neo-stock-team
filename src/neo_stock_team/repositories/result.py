from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.result import ResultDoc


async def create_result_doc(session: AsyncSession, **kwargs) -> ResultDoc:
    doc = ResultDoc(**kwargs)
    session.add(doc)
    await session.commit()
    await session.refresh(doc)
    return doc


async def list_result_docs(session: AsyncSession, workflow_run_id: str) -> list[ResultDoc]:
    stmt = (
        select(ResultDoc)
        .where(ResultDoc.workflow_run_id == workflow_run_id)
        .order_by(ResultDoc.created_at.asc())
    )
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_result_doc(session: AsyncSession, doc_id: str) -> ResultDoc | None:
    return await session.get(ResultDoc, doc_id)
