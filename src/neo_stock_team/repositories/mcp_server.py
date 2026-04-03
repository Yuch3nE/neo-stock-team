from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.agent import Agent
from neo_stock_team.models.mcp_server import MCPServer


async def list_mcp_servers(session: AsyncSession, owner_id: str | None = None) -> list[MCPServer]:
    stmt = select(MCPServer).order_by(MCPServer.created_at.desc())
    if owner_id is not None:
        stmt = stmt.where(MCPServer.owner_id == owner_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_mcp_server(session: AsyncSession, server_id: str, owner_id: str | None = None) -> MCPServer | None:
    stmt = select(MCPServer).where(MCPServer.id == server_id)
    if owner_id is not None:
        stmt = stmt.where(MCPServer.owner_id == owner_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def create_mcp_server(session: AsyncSession, *, owner_id: str, **kwargs) -> MCPServer:
    server = MCPServer(owner_id=owner_id, **kwargs)
    session.add(server)
    await session.commit()
    await session.refresh(server)
    return server


async def update_mcp_server(session: AsyncSession, server: MCPServer, **kwargs) -> MCPServer:
    for key, value in kwargs.items():
        setattr(server, key, value)
    await session.commit()
    await session.refresh(server)
    return server


async def delete_mcp_server(session: AsyncSession, server: MCPServer) -> None:
    await session.delete(server)
    await session.commit()


async def find_agents_referencing_mcp_server(session: AsyncSession, server_id: str) -> list[Agent]:
    stmt = select(Agent)
    result = await session.execute(stmt)
    agents = result.scalars().all()
    referencing: list[Agent] = []
    for agent in agents:
        for source in agent.tool_sources_json or []:
            if source.get("type") == "mcp" and source.get("mcp_server_id") == server_id:
                referencing.append(agent)
                break
    return referencing
