"""Agent 执行器（ReAct 循环）测试。"""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, MagicMock

import pytest
from langchain_core.messages import AIMessageChunk, HumanMessage, ToolMessage
from langchain_core.tools import tool

from neo_stock_team.engine.agent import AgentExecutionError, run_agent
from neo_stock_team.engine.events import AGENT_COMPLETED, AGENT_TOOL_CALLING, AGENT_TOOL_RESULT, EventEmitter
from neo_stock_team.engine.types import AgentResult
from neo_stock_team.tools.base import data_source_tool


def _make_mock_model(responses: list[AIMessageChunk]) -> MagicMock:
    """创建一个 mock LLM 模型，按顺序返回 responses。"""
    model = MagicMock()
    call_count = 0

    def bind_tools(tools):
        return model

    model.bind_tools = bind_tools

    async def astream(messages):
        nonlocal call_count
        if call_count < len(responses):
            chunk = responses[call_count]
            call_count += 1
            yield chunk

    model.astream = astream
    return model


# --- 基本 ReAct 循环测试 ---


async def test_run_agent_no_tools():
    """无工具时直接返回 LLM 响应。"""
    response = AIMessageChunk(content="分析结果：平安银行基本面良好")
    model = _make_mock_model([response])

    result = await run_agent(
        model=model,
        tools=[],
        messages=[HumanMessage(content="分析平安银行")],
    )

    assert isinstance(result, AgentResult)
    assert "平安银行" in result.output
    assert result.data_attachments is None


async def test_run_agent_with_tool_call():
    """有工具调用时执行工具并返回结果。"""

    @tool
    def get_price(symbol: str) -> str:
        """获取股票价格"""
        return f"{symbol}: 25.50"

    # 第一轮: LLM 返回 tool_call
    tool_call_response = AIMessageChunk(
        content="",
        tool_calls=[{"name": "get_price", "args": {"symbol": "000001"}, "id": "call_1"}],
    )
    # 第二轮: LLM 返回最终结果
    final_response = AIMessageChunk(content="平安银行当前价格为 25.50 元")

    model = _make_mock_model([tool_call_response, final_response])

    result = await run_agent(
        model=model,
        tools=[get_price],
        messages=[HumanMessage(content="查询 000001 价格")],
    )

    assert "25.50" in result.output
    # messages 应包含: user + AI(tool_call) + ToolMessage + AI(final)
    assert len(result.messages) >= 4


async def test_run_agent_data_attachments():
    """data_source_tool 自动收集 data_attachments。"""

    @data_source_tool(data_type="table", title="财务数据")
    def get_finance(symbol: str) -> str:
        """获取财务数据"""
        return '{"revenue": "1200亿"}'

    # 第一轮: 调用 data_source_tool
    tool_call_response = AIMessageChunk(
        content="",
        tool_calls=[{"name": "get_finance", "args": {"symbol": "600519"}, "id": "call_2"}],
    )
    # 第二轮: 最终结果
    final_response = AIMessageChunk(content="贵州茅台营收 1200 亿")

    model = _make_mock_model([tool_call_response, final_response])

    result = await run_agent(
        model=model,
        tools=[get_finance],
        messages=[HumanMessage(content="查财务数据")],
    )

    assert result.data_attachments is not None
    assert len(result.data_attachments) == 1
    assert result.data_attachments[0]["type"] == "table"
    assert result.data_attachments[0]["title"] == "财务数据"
    assert "1200亿" in result.data_attachments[0]["content"]


async def test_run_agent_max_rounds():
    """达到 max_tool_rounds 后停止循环。"""

    @tool
    def endless_tool(x: str) -> str:
        """永远返回数据的工具"""
        return "more data"

    # 每轮都返回 tool_call（模拟无限循环）
    tool_call = AIMessageChunk(
        content="",
        tool_calls=[{"name": "endless_tool", "args": {"x": "go"}, "id": "call_loop"}],
    )

    responses = [tool_call] * 5  # 5 轮 tool_call
    model = _make_mock_model(responses)

    result = await run_agent(
        model=model,
        tools=[endless_tool],
        messages=[HumanMessage(content="go")],
        max_tool_rounds=3,
    )

    # 应该在 3 轮后停止
    assert isinstance(result, AgentResult)


async def test_run_agent_tool_not_found():
    """工具不存在时返回错误让 LLM 调整。"""

    # LLM 尝试调用不存在的工具
    tool_call_response = AIMessageChunk(
        content="",
        tool_calls=[{"name": "nonexistent_tool", "args": {}, "id": "call_bad"}],
    )
    # 第二轮: LLM 调整后返回正常结果
    final_response = AIMessageChunk(content="抱歉，无法找到该工具")

    model = _make_mock_model([tool_call_response, final_response])

    result = await run_agent(
        model=model,
        tools=[],
        messages=[HumanMessage(content="test")],
    )

    assert isinstance(result, AgentResult)
    # 检查 messages 中有"工具不存在"的 ToolMessage
    tool_messages = [m for m in result.messages if isinstance(m, ToolMessage)]
    assert any("工具不存在" in m.content for m in tool_messages)


async def test_run_agent_event_emitter():
    """事件发射器在执行过程中被正确调用。"""
    emitted_events: list[str] = []

    emitter = EventEmitter()
    emitter.subscribe(AGENT_TOOL_CALLING, lambda data: emitted_events.append("tool_calling"))
    emitter.subscribe(AGENT_TOOL_RESULT, lambda data: emitted_events.append("tool_result"))
    emitter.subscribe(AGENT_COMPLETED, lambda data: emitted_events.append("completed"))

    @tool
    def simple_tool(x: str) -> str:
        """简单工具"""
        return "ok"

    tool_call_response = AIMessageChunk(
        content="",
        tool_calls=[{"name": "simple_tool", "args": {"x": "test"}, "id": "call_evt"}],
    )
    final_response = AIMessageChunk(content="完成")

    model = _make_mock_model([tool_call_response, final_response])

    await run_agent(
        model=model,
        tools=[simple_tool],
        messages=[HumanMessage(content="test")],
        event_emitter=emitter,
    )

    assert "tool_calling" in emitted_events
    assert "tool_result" in emitted_events
    assert "completed" in emitted_events


# --- M8 重试测试 ---


def _make_failing_then_success_model(
    fail_count: int,
    error: Exception,
    success_response: AIMessageChunk,
) -> MagicMock:
    """前 fail_count 次调用抛出 error，之后成功返回 success_response。"""
    model = MagicMock()
    call_count = 0

    def bind_tools(tools):
        return model

    model.bind_tools = bind_tools

    async def astream(messages):
        nonlocal call_count
        call_count += 1
        if call_count <= fail_count:
            raise error
        yield success_response

    model.astream = astream
    return model


async def test_run_agent_llm_retry_success(monkeypatch):
    """LLM 第 1 次 rate_limit 失败，第 2 次成功（§17.1：3 次指数退避）。"""
    monkeypatch.setattr(asyncio, "sleep", AsyncMock(return_value=None))
    success = AIMessageChunk(content="分析完成")
    model = _make_failing_then_success_model(
        fail_count=1,
        error=Exception("429 rate limit exceeded"),
        success_response=success,
    )

    result = await run_agent(
        model=model,
        tools=[],
        messages=[HumanMessage(content="分析")],
    )

    assert result.output == "分析完成"
    assert not result.is_failed


async def test_run_agent_llm_retry_exhausted(monkeypatch):
    """LLM 连续 3 次超时，耗尽后抛出 AgentExecutionError（§17.1）。"""
    monkeypatch.setattr(asyncio, "sleep", AsyncMock(return_value=None))
    model = _make_failing_then_success_model(
        fail_count=10,
        error=TimeoutError(),
        success_response=AIMessageChunk(content="never"),
    )

    with pytest.raises(AgentExecutionError, match="LLM 调用重试耗尽"):
        await run_agent(
            model=model,
            tools=[],
            messages=[HumanMessage(content="分析")],
        )


async def test_run_agent_tool_retry_success(monkeypatch):
    """工具第 1 次 timeout，第 2 次成功（§17.2：2 次固定间隔 0s 重试）。"""
    monkeypatch.setattr(asyncio, "sleep", AsyncMock(return_value=None))
    call_count = 0

    @tool
    async def flaky_tool(x: str) -> str:
        """不稳定工具"""
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            raise TimeoutError()
        return "tool_ok"

    tool_call_response = AIMessageChunk(
        content="",
        tool_calls=[{"name": "flaky_tool", "args": {"x": "test"}, "id": "call_r1"}],
    )
    final_response = AIMessageChunk(content="工具成功")
    model = _make_mock_model([tool_call_response, final_response])

    result = await run_agent(
        model=model,
        tools=[flaky_tool],
        messages=[HumanMessage(content="test")],
        tool_timeout_seconds=5.0,
    )

    assert "工具成功" in result.output
    assert call_count == 2  # 确认重试了一次


async def test_run_agent_tool_retry_exhausted(monkeypatch):
    """工具连续 2 次失败，LLM 收到"不可用"消息（§17.2）。"""
    monkeypatch.setattr(asyncio, "sleep", AsyncMock(return_value=None))

    @tool
    async def always_broken(x: str) -> str:
        """永远连接失败的工具"""
        raise ConnectionError("connection refused")

    tool_call_response = AIMessageChunk(
        content="",
        tool_calls=[{"name": "always_broken", "args": {"x": "test"}, "id": "call_r2"}],
    )
    final_response = AIMessageChunk(content="工具不可用，跳过")
    model = _make_mock_model([tool_call_response, final_response])

    result = await run_agent(
        model=model,
        tools=[always_broken],
        messages=[HumanMessage(content="test")],
        tool_timeout_seconds=5.0,
    )

    # 工具应返回"不可用"消息，不抛异常
    assert isinstance(result, AgentResult)
    tool_msgs = [m for m in result.messages if isinstance(m, ToolMessage)]
    assert any("不可用" in m.content for m in tool_msgs)
