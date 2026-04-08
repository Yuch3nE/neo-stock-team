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
    assert len(loaded.tool_sources_json) == 2
    assert loaded.tool_sources_json[0]["name"] == "search"
    assert loaded.tool_sources_json[1]["uri"] == "http://localhost:3001"


@pytest.mark.asyncio
async def test_json_type_null(db_session: AsyncSession):
    """JSONType 列能正确存储 None。"""
    agent = Agent(
        name="null_json_agent",
        system_prompt="test",
        owner_id="fake-owner-id",
        tool_sources_json=None,
    )
    db_session.add(agent)
    await db_session.flush()

    loaded = await db_session.get(Agent, agent.id)
    assert loaded is not None
    assert loaded.tool_sources_json is None


@pytest.mark.asyncio
async def test_json_type_preserves_chinese_in_sqlite_storage(db_session: AsyncSession):
    """SQLite 底层 JSON 文本应保留中文，不写成 \\uXXXX。"""
    agent = Agent(
        name="cn_json_agent",
        system_prompt="test",
        owner_id="fake-owner-id",
        tool_sources_json=[{"type": "local", "name": "价格分析"}, {"note": "中文测试"}],
    )
    db_session.add(agent)
    await db_session.flush()

    conn = await db_session.connection()
    result = await conn.exec_driver_sql(
        "SELECT tool_sources_json FROM agents WHERE id = ?",
        (agent.id,),
    )
    row = result.one()
    raw_tool_sources = row[0]

    assert "价格分析" in raw_tool_sources
    assert "中文测试" in raw_tool_sources
    assert "\\u4e2d\\u6587" not in raw_tool_sources
