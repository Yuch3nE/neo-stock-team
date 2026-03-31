from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.agent import Agent


async def list_agents(session: AsyncSession, owner_id: str | None = None) -> list[Agent]:
    stmt = select(Agent).order_by(Agent.created_at.desc())
    if owner_id is not None:
        stmt = stmt.where(Agent.owner_id == owner_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_agent(session: AsyncSession, agent_id: str, owner_id: str | None = None) -> Agent | None:
    stmt = select(Agent).where(Agent.id == agent_id)
    if owner_id is not None:
        stmt = stmt.where(Agent.owner_id == owner_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def create_agent(session: AsyncSession, *, owner_id: str, **kwargs) -> Agent:
    agent = Agent(owner_id=owner_id, **kwargs)
    session.add(agent)
    await session.commit()
    await session.refresh(agent)
    return agent


async def update_agent(session: AsyncSession, agent: Agent, **kwargs) -> Agent:
    for key, value in kwargs.items():
        if value is not None:
            setattr(agent, key, value)
    await session.commit()
    await session.refresh(agent)
    return agent


async def delete_agent(session: AsyncSession, agent: Agent) -> None:
    await session.delete(agent)
    await session.commit()
