"""M2 单元测试 — LLM 工厂、工具注册表、Agent 执行器（Mock LLM，无需 API key）。"""

from unittest.mock import patch

import pytest
from langchain_core.language_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage
from langchain_core.tools import tool

from neo_stock_team.engine.agent import run_agent
from neo_stock_team.engine.llm import create_llm, parse_model_string
from neo_stock_team.tools.registry import clear_registry, get_tool, get_tools, list_tool_names, register_tool

# ═══════════════════════════════════════════════════════════════════════════
# LLM 工厂测试
# ═══════════════════════════════════════════════════════════════════════════


def test_parse_model_string():
    assert parse_model_string("openai/gpt-4o") == ("openai", "gpt-4o")
    assert parse_model_string("anthropic/claude-sonnet-4-20250514") == ("anthropic", "claude-sonnet-4-20250514")
    assert parse_model_string("deepseek/deepseek-chat") == ("deepseek", "deepseek-chat")


def test_parse_model_string_invalid():
    with pytest.raises(ValueError, match="provider/model"):
        parse_model_string("invalid")


@patch("neo_stock_team.engine.llm.settings")
def test_create_llm_openai(mock_settings):
    mock_settings.default_model = "openai/gpt-4o"
    mock_settings.openai_api_key = "sk-test"
    mock_settings.openai_base_url = None
    llm = create_llm({"model": "openai/gpt-4o", "temperature": 0.5})
    from langchain_openai import ChatOpenAI

    assert isinstance(llm, ChatOpenAI)


@patch("neo_stock_team.engine.llm.settings")
def test_create_llm_anthropic(mock_settings):
    mock_settings.anthropic_api_key = "sk-ant-test"
    llm = create_llm({"model": "anthropic/claude-sonnet-4-20250514"})
    from langchain_anthropic import ChatAnthropic

    assert isinstance(llm, ChatAnthropic)


@patch("neo_stock_team.engine.llm.settings")
def test_create_llm_deepseek(mock_settings):
    mock_settings.deepseek_api_key = "sk-ds-test"
    llm = create_llm({"model": "deepseek/deepseek-chat"})
    from langchain_openai import ChatOpenAI

    assert isinstance(llm, ChatOpenAI)


@patch("neo_stock_team.engine.llm.settings")
def test_create_llm_default(mock_settings):
    mock_settings.default_model = "openai/gpt-4o"
    mock_settings.openai_api_key = "sk-test"
    mock_settings.openai_base_url = None
    llm = create_llm(None)
    from langchain_openai import ChatOpenAI

    assert isinstance(llm, ChatOpenAI)


def test_create_llm_unsupported_provider():
    with pytest.raises(ValueError, match="不支持的 LLM 提供商"):
        create_llm({"model": "unknown/some-model"})


# ═══════════════════════════════════════════════════════════════════════════
# 工具注册表测试
# ═══════════════════════════════════════════════════════════════════════════


@pytest.fixture(autouse=True)
def _clean_registry():
    """每个测试前后清理注册表。"""
    clear_registry()
    yield
    clear_registry()


@tool
def dummy_tool(x: str) -> str:
    """虚拟工具。"""
    return f"result: {x}"


def test_register_and_get_tool():
    register_tool(dummy_tool)
    assert get_tool("dummy_tool") is dummy_tool


def test_get_tool_not_found():
    with pytest.raises(KeyError, match="工具未注册"):
        get_tool("nonexistent")


def test_get_tools_batch():
    register_tool(dummy_tool)
    tools = get_tools(["dummy_tool"])
    assert len(tools) == 1


def test_list_tool_names():
    register_tool(dummy_tool)
    assert "dummy_tool" in list_tool_names()


# ═══════════════════════════════════════════════════════════════════════════
# Agent 执行器测试
# ═══════════════════════════════════════════════════════════════════════════


class _FakeLLM(FakeMessagesListChatModel):
    """支持 bind_tools 的 fake LLM。"""

    def bind_tools(self, tools, **kwargs):  # noqa: ARG002
        return self


def _make_fake_llm(*responses: AIMessage) -> _FakeLLM:
    """创建返回预定义消息序列的 fake LLM，支持 bind_tools。"""
    return _FakeLLM(responses=list(responses))


async def _collect_events(gen) -> list[dict]:
    """收集 AsyncGenerator 所有事件。"""
    events = []
    async for event in gen:
        events.append(event)
    return events


@pytest.mark.asyncio
async def test_agent_simple_response():
    """Agent 无工具时直接返回 LLM 文本。"""
    fake_llm = _make_fake_llm(AIMessage(content="分析结果：平安银行基本面良好"))

    with patch("neo_stock_team.engine.agent.create_llm", return_value=fake_llm):
        events = await _collect_events(
            run_agent(
                system_prompt="你是分析师",
                input_text="分析平安银行",
            )
        )

    # 应有 streaming_delta + completed
    types = [e["type"] for e in events]
    assert "completed" in types
    completed = next(e for e in events if e["type"] == "completed")
    assert "平安银行" in completed["data"]["output"]
    assert completed["data"]["data_attachments"] == []


@tool
def mock_search(query: str) -> str:
    """模拟搜索工具。"""
    return f"搜到了: {query}"


@pytest.mark.asyncio
async def test_agent_tool_call():
    """Agent 执行工具调用 → 再返回最终文本。"""
    # 第一轮：LLM 返回 tool_call
    msg_with_tool = AIMessage(
        content="",
        tool_calls=[{"name": "mock_search", "args": {"query": "000001"}, "id": "tc1", "type": "tool_call"}],
    )
    # 第二轮：LLM 返回最终结果
    msg_final = AIMessage(content="基于搜索结果，平安银行估值合理")
    fake_llm = _make_fake_llm(msg_with_tool, msg_final)

    register_tool(mock_search)

    with patch("neo_stock_team.engine.agent.create_llm", return_value=fake_llm):
        events = await _collect_events(
            run_agent(
                input_text="分析000001",
                tool_names=["mock_search"],
            )
        )

    types = [e["type"] for e in events]
    assert "tool_called" in types
    assert "tool_result" in types
    assert "completed" in types
    completed = next(e for e in events if e["type"] == "completed")
    assert "平安银行" in completed["data"]["output"]


@tool(response_format="content_and_artifact")
def artifact_tool(symbol: str) -> tuple[str, dict]:
    """返回 artifact 的工具。"""
    return f"{symbol} 信息", {
        "id": "att-1",
        "type": "json",
        "title": f"{symbol}数据",
        "content": '{"price": 15.5}',
    }


@pytest.mark.asyncio
async def test_agent_data_attachment_collection():
    """验证 Tool artifact 自动收集为 data_attachment。"""
    msg_with_tool = AIMessage(
        content="",
        tool_calls=[{"name": "artifact_tool", "args": {"symbol": "000001"}, "id": "tc1", "type": "tool_call"}],
    )
    msg_final = AIMessage(content="分析完成")
    fake_llm = _make_fake_llm(msg_with_tool, msg_final)

    register_tool(artifact_tool)

    with patch("neo_stock_team.engine.agent.create_llm", return_value=fake_llm):
        events = await _collect_events(
            run_agent(
                input_text="获取数据",
                tool_names=["artifact_tool"],
            )
        )

    completed = next(e for e in events if e["type"] == "completed")
    attachments = completed["data"]["data_attachments"]
    assert len(attachments) == 1
    assert attachments[0]["id"] == "att-1"
    assert attachments[0]["type"] == "json"
    assert attachments[0]["title"] == "000001数据"


@tool
def flaky_tool(x: str) -> str:
    """第一次调用抛异常，第二次成功。"""
    if not hasattr(flaky_tool, "_called"):
        flaky_tool._called = True  # type: ignore[attr-defined]
        raise TimeoutError("模拟超时")
    return f"ok: {x}"


@pytest.mark.asyncio
async def test_agent_tool_retry():
    """工具首次失败 → 重试成功。"""
    # 重置 flaky_tool 状态
    if hasattr(flaky_tool, "_called"):
        del flaky_tool._called  # type: ignore[attr-defined]

    msg_with_tool = AIMessage(
        content="",
        tool_calls=[{"name": "flaky_tool", "args": {"x": "test"}, "id": "tc1", "type": "tool_call"}],
    )
    msg_final = AIMessage(content="完成")
    fake_llm = _make_fake_llm(msg_with_tool, msg_final)

    register_tool(flaky_tool)

    with patch("neo_stock_team.engine.agent.create_llm", return_value=fake_llm), patch(
        "neo_stock_team.engine.agent.TOOL_RETRY_INTERVAL", 0.01
    ):
        events = await _collect_events(
            run_agent(
                input_text="测试重试",
                tool_names=["flaky_tool"],
            )
        )

    completed = next(e for e in events if e["type"] == "completed")
    assert completed["data"]["output"] == "完成"


@pytest.mark.asyncio
async def test_agent_max_iterations():
    """验证 max_iterations 保护：LLM 持续返回 tool_calls 时强制终止。"""
    register_tool(mock_search)

    # 每轮都返回 tool_call
    tool_msg = AIMessage(
        content="",
        tool_calls=[{"name": "mock_search", "args": {"query": "loop"}, "id": "tc1", "type": "tool_call"}],
    )
    # 生成足够多的 tool_call 响应
    responses = [tool_msg] * 5
    fake_llm = _make_fake_llm(*responses)

    with patch("neo_stock_team.engine.agent.create_llm", return_value=fake_llm):
        events = await _collect_events(
            run_agent(
                input_text="无限循环测试",
                tool_names=["mock_search"],
                max_iterations=3,
            )
        )

    completed = next(e for e in events if e["type"] == "completed")
    # 应被 max_iterations 强制终止
    assert completed is not None
    assert len([e for e in events if e["type"] == "tool_called"]) == 3
