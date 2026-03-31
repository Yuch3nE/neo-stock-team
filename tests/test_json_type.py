import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.agent import Agent


@pytest.mark.asyncio
async def test_json_type_round_trip(db_session: AsyncSession):
    """JSONType 列在 SQLite 下能正确读写 dict/list。"""
    agent = Agent(
        name="json_test_agent",
        system_prompt="test",
        owner_id="fake-owner-id",
        model_config_json={"provider": "openai", "model": "gpt-4o", "temperature": 0.5},
        tool_sources_json=[
            {"type": "local", "name": "search"},
            {"type": "mcp", "uri": "http://localhost:3001", "tools": None},
        ],
    )
    db_session.add(agent)
    await db_session.flush()

    # 重新查询
    loaded = await db_session.get(Agent, agent.id)
    assert loaded is not None
    assert loaded.model_config_json["provider"] == "openai"
    assert loaded.model_config_json["temperature"] == 0.5
    assert len(loaded.tool_sources_json) == 2
    assert loaded.tool_sources_json[0]["name"] == "search"


@pytest.mark.asyncio
async def test_json_type_null(db_session: AsyncSession):
    """JSONType 列能正确存储 None。"""
    agent = Agent(
        name="null_json_agent",
        system_prompt="test",
        owner_id="fake-owner-id",
        model_config_json=None,
        tool_sources_json=None,
    )
    db_session.add(agent)
    await db_session.flush()

    loaded = await db_session.get(Agent, agent.id)
    assert loaded is not None
    assert loaded.model_config_json is None
    assert loaded.tool_sources_json is None
