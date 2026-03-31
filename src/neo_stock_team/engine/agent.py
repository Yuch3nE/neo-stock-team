from __future__ import annotations

import asyncio
import logging
from typing import TYPE_CHECKING, cast

from langchain_core.messages import AIMessage, AIMessageChunk, BaseMessage, ToolMessage

from neo_stock_team.engine.context import compress_messages, count_message_tokens
from neo_stock_team.engine.events import (
    AGENT_COMPLETED,
    AGENT_LLM_END,
    AGENT_LLM_START,
    AGENT_STREAMING_DELTA,
    AGENT_TOOL_CALLING,
    AGENT_TOOL_RESULT,
    EventEmitter,
)
from neo_stock_team.engine.types import AgentResult, DataAttachment

if TYPE_CHECKING:
    from langchain_core.language_models import BaseChatModel
    from langchain_core.tools import BaseTool
    from langmem.short_term import RunningSummary

logger = logging.getLogger(__name__)


async def run_agent(
    model: BaseChatModel,
    tools: list[BaseTool],
    messages: list[BaseMessage],
    *,
    max_tool_rounds: int = 15,
    tool_timeout_seconds: float = 30.0,
    event_emitter: EventEmitter | None = None,
    running_summary: RunningSummary | None = None,
    max_tokens_before_summary: int | None = None,
) -> AgentResult:
    """自实现 ReAct 循环，按 design.md §11.2 精确实现。

    流程:
    1. model.bind_tools(tools).astream(messages) 流式调用 LLM
    2. 收集 streaming_delta 事件
    3. 检查 response.tool_calls
    4. 无 tool_calls → 结束循环
    5. 有 tool_calls → 逐个调用工具（一期顺序执行）
    6. data_source_tool 自动收集 DataAttachment
    7. 工具不存在 → 返回 "工具不存在" 让 LLM 调整
    8. 每轮结束后检查 token 数，超阈值则 compress_messages
    9. 达到 max_tool_rounds 后用最后 LLM 响应作为输出
    """
    tools_by_name: dict[str, BaseTool] = {t.name: t for t in tools}
    data_attachments: list[DataAttachment] = []
    rounds = 0
    bound_model = model.bind_tools(tools) if tools else model

    response: AIMessageChunk | AIMessage | None = None

    while rounds < max_tool_rounds:
        # 1. LLM 流式调用
        if event_emitter:
            event_emitter.emit(AGENT_LLM_START, {})

        response = None
        async for chunk in bound_model.astream(messages):
            response = chunk if response is None else cast(AIMessageChunk, response + chunk)
            if event_emitter:
                event_emitter.emit(AGENT_STREAMING_DELTA, {"chunk": chunk})

        if response is None:
            response = AIMessageChunk(content="")

        messages.append(response)

        has_tool_calls = bool(response.tool_calls)
        if event_emitter:
            event_emitter.emit(AGENT_LLM_END, {"has_tool_calls": has_tool_calls})

        # 2. 无 tool_calls → 结束
        if not has_tool_calls:
            break

        # 3. 执行工具 → 收集结果
        for tool_call in response.tool_calls:
            tool_name = tool_call["name"]
            tool = tools_by_name.get(tool_name)

            if tool is None:
                # 工具不存在，返回错误信息让 LLM 自行调整
                messages.append(ToolMessage(content="工具不存在", tool_call_id=tool_call["id"]))
                continue

            if event_emitter:
                event_emitter.emit(AGENT_TOOL_CALLING, {"tool_name": tool_name})

            result = await asyncio.wait_for(
                tool.ainvoke(tool_call["args"]),
                timeout=tool_timeout_seconds,
            )

            # data_attachments 自动收集
            if getattr(tool, "is_data_source", False):
                data_attachments.append(
                    DataAttachment(
                        id=tool_call["id"] or "",
                        type=getattr(tool, "data_type", "json"),
                        title=getattr(tool, "data_title", tool_name),
                        content=str(result),
                    )
                )

            messages.append(ToolMessage(content=str(result), tool_call_id=tool_call["id"]))

            if event_emitter:
                event_emitter.emit(AGENT_TOOL_RESULT, {"tool_name": tool_name})

        rounds += 1

        # 4. 上下文压缩检查
        if max_tokens_before_summary and count_message_tokens(messages) > max_tokens_before_summary:
            result_summary = await compress_messages(messages, running_summary, model)
            messages = list(result_summary.messages)
            running_summary = result_summary.running_summary

    output = str(response.content) if response else ""

    if event_emitter:
        output_preview = output[:200]
        event_emitter.emit(AGENT_COMPLETED, {"output_preview": output_preview})

    return AgentResult(
        output=output,
        data_attachments=data_attachments if data_attachments else None,
        messages=messages,
        running_summary=running_summary,
    )
