from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.department import Department


async def list_departments(session: AsyncSession, owner_id: str | None = None) -> list[Department]:
    stmt = select(Department).order_by(Department.created_at.desc())
    if owner_id is not None:
        stmt = stmt.where(Department.owner_id == owner_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_department(session: AsyncSession, dept_id: str, owner_id: str | None = None) -> Department | None:
    stmt = select(Department).where(Department.id == dept_id)
    if owner_id is not None:
        stmt = stmt.where(Department.owner_id == owner_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def create_department(session: AsyncSession, *, owner_id: str, **kwargs) -> Department:
    dept = Department(owner_id=owner_id, **kwargs)
    session.add(dept)
    await session.commit()
    await session.refresh(dept)
    return dept


async def update_department(session: AsyncSession, dept: Department, **kwargs) -> Department:
    for key, value in kwargs.items():
        if value is not None:
            setattr(dept, key, value)
    await session.commit()
    await session.refresh(dept)
    return dept


async def delete_department(session: AsyncSession, dept: Department) -> None:
    await session.delete(dept)
    await session.commit()
