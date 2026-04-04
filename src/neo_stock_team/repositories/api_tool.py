from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.agent import Agent
from neo_stock_team.models.api_tool import APITool


async def list_api_tools(session: AsyncSession, owner_id: str | None = None) -> list[APITool]:
    stmt = select(APITool).order_by(APITool.created_at.desc())
    if owner_id is not None:
        stmt = stmt.where(APITool.owner_id == owner_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_api_tool(session: AsyncSession, tool_id: str, owner_id: str | None = None) -> APITool | None:
    stmt = select(APITool).where(APITool.id == tool_id)
    if owner_id is not None:
        stmt = stmt.where(APITool.owner_id == owner_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def create_api_tool(session: AsyncSession, *, owner_id: str, **kwargs) -> APITool:
    tool = APITool(owner_id=owner_id, **kwargs)
    session.add(tool)
    await session.commit()
    await session.refresh(tool)
    return tool


async def update_api_tool(session: AsyncSession, tool: APITool, **kwargs) -> APITool:
    for key, value in kwargs.items():
        setattr(tool, key, value)
    await session.commit()
    await session.refresh(tool)
    return tool


async def delete_api_tool(session: AsyncSession, tool: APITool) -> None:
    await session.delete(tool)
    await session.commit()


async def find_agents_referencing_api_tool(session: AsyncSession, tool_id: str) -> list[Agent]:
    stmt = select(Agent)
    result = await session.execute(stmt)
    agents = result.scalars().all()
    referencing: list[Agent] = []
    for agent in agents:
        for source in agent.tool_sources_json or []:
            if source.get("type") == "api" and source.get("api_tool_id") == tool_id:
                referencing.append(agent)
                break
    return referencing
