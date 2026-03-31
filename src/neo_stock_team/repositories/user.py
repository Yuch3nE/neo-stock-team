from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.user import User


async def get_by_username(session: AsyncSession, username: str) -> User | None:
    result = await session.execute(select(User).where(User.username == username))
    return result.scalar_one_or_none()


async def count_users(session: AsyncSession) -> int:
    return await session.scalar(select(func.count()).select_from(User)) or 0


async def create_user(
    session: AsyncSession, *, username: str, email: str | None, hashed_password: str, role: str
) -> User:
    user = User(username=username, email=email, hashed_password=hashed_password, role=role)
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user
