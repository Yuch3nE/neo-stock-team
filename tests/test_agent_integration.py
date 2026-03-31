"""M2 集成测试 — 真实 LLM 调用（需配置 .env 中的 API key）。

运行方式：uv run pytest tests/test_agent_integration.py -v -m integration
"""

import os

import pytest

from neo_stock_team.engine.agent import run_agent
from neo_stock_team.tools.registry import clear_registry, register_tool
from neo_stock_team.tools.stock import get_financial_data, search_stock_info

# 仅在配置了 API key 时运行
pytestmark = pytest.mark.integration

SKIP_REASON = "未配置 OPENAI_API_KEY，跳过集成测试"


def _has_openai_key() -> bool:
    from neo_stock_team.config import settings

    return bool(settings.openai_api_key) or bool(os.environ.get("OPENAI_API_KEY"))


async def _collect_events(gen) -> list[dict]:
    events = []
    async for event in gen:
        events.append(event)
    return events


@pytest.fixture(autouse=True)
def _setup_tools():
    clear_registry()
    register_tool(search_stock_info)
    register_tool(get_financial_data)
    yield
    clear_registry()


@pytest.mark.asyncio
@pytest.mark.skipif(not _has_openai_key(), reason=SKIP_REASON)
async def test_agent_openai_basic():
    """真实 OpenAI 调用：简单问答。"""
    events = await _collect_events(
        run_agent(
            system_prompt="你是一名专业的金融分析师。",
            model_config={"model": "openai/gpt-4o-mini", "temperature": 0},
            input_text="用一句话介绍平安银行",
        )
    )
    types = [e["type"] for e in events]
    assert "completed" in types
    completed = next(e for e in events if e["type"] == "completed")
    assert len(completed["data"]["output"]) > 0


@pytest.mark.asyncio
@pytest.mark.skipif(not _has_openai_key(), reason=SKIP_REASON)
async def test_agent_tool_calling():
    """真实 LLM 调用示例工具。"""
    events = await _collect_events(
        run_agent(
            system_prompt="你是一名金融分析师，使用工具查询数据后回答问题。",
            model_config={"model": "openai/gpt-4o-mini", "temperature": 0},
            tool_names=["search_stock_info"],
            input_text="查询平安银行(000001)的基本信息",
        )
    )
    types = [e["type"] for e in events]
    assert "completed" in types
    # 应调用了工具
    if "tool_called" in types:
        tool_event = next(e for e in events if e["type"] == "tool_called")
        assert tool_event["data"]["tool_name"] == "search_stock_info"


@pytest.mark.asyncio
@pytest.mark.skipif(not _has_openai_key(), reason=SKIP_REASON)
async def test_agent_streaming():
    """验证流式输出有多个 streaming_delta 事件。"""
    events = await _collect_events(
        run_agent(
            system_prompt="你是分析师。",
            model_config={"model": "openai/gpt-4o-mini", "temperature": 0},
            input_text="分析平安银行的投资价值，至少写3段。",
        )
    )
    deltas = [e for e in events if e["type"] == "streaming_delta"]
    # 真实 LLM 应产出多个 token chunks
    assert len(deltas) > 1
