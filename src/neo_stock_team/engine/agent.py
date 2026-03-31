"""M2.3/M2.4/M2.6 — Agent 执行器：自建 ReAct 循环。

核心接口 `run_agent()` 是一个 AsyncGenerator，逐步 yield AgentEvent：
- streaming_delta: LLM 输出的每个 token
- tool_called: 工具被调用
- completed: Agent 执行结束，携带最终输出和 data_attachments
"""

import asyncio
import logging
import uuid
from collections.abc import AsyncGenerator

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage

from neo_stock_team.engine.llm import create_llm
from neo_stock_team.engine.types import AgentEvent, DataAttachment
from neo_stock_team.tools.registry import get_tools

logger = logging.getLogger(__name__)

# 工具执行重试配置
TOOL_MAX_RETRIES = 2
TOOL_RETRY_INTERVAL = 2.0  # 秒
RETRYABLE_TOOL_ERRORS = (TimeoutError, ConnectionError, OSError)

# ReAct 循环最大迭代次数
MAX_ITERATIONS = 10


def _build_messages(
    system_prompt: str,
    guidance_prompt: str,
    input_text: str,
    upstream_context: str | None = None,
) -> list[BaseMessage]:
    """构建初始消息列表。"""
    messages: list[BaseMessage] = []

    # system_prompt + guidance_prompt 合并为单条 SystemMessage
    sys_parts = []
    if system_prompt:
        sys_parts.append(system_prompt)
    if guidance_prompt:
        sys_parts.append(f"## 指导提示\n{guidance_prompt}")
    if sys_parts:
        messages.append(SystemMessage(content="\n\n".join(sys_parts)))

    # 上游结果作为 context
    if upstream_context:
        messages.append(HumanMessage(content=f"## 上游分析结果\n{upstream_context}"))

    # 用户输入
    messages.append(HumanMessage(content=input_text))

    return messages


async def _execute_tool_with_retry(tool, tool_call: dict) -> ToolMessage:
    """执行工具调用，含重试逻辑。"""
    tool_call_id = tool_call["id"]
    last_error = None

    for attempt in range(TOOL_MAX_RETRIES + 1):
        try:
            # 传入完整 tool_call dict，使 content_and_artifact 工具返回 ToolMessage（含 artifact）
            result = await tool.ainvoke(tool_call)
            # content_and_artifact 模式下，result 是 ToolMessage
            if isinstance(result, ToolMessage):
                return result
            # 普通模式下，result 是字符串
            return ToolMessage(content=str(result), tool_call_id=tool_call_id)
        except RETRYABLE_TOOL_ERRORS as e:
            last_error = e
            if attempt < TOOL_MAX_RETRIES:
                logger.warning(
                    "工具 %s 执行失败 (第 %d 次)，%0.1fs 后重试: %s",
                    tool.name, attempt + 1, TOOL_RETRY_INTERVAL, e,
                )
                await asyncio.sleep(TOOL_RETRY_INTERVAL)
            else:
                logger.error("工具 %s 重试耗尽: %s", tool.name, e)

    # 重试耗尽 → 返回工具不可用消息
    return ToolMessage(
        content=f"工具 {tool.name} 暂时不可用: {last_error}",
        tool_call_id=tool_call_id,
    )


def _collect_data_attachments(tool_messages: list[ToolMessage]) -> list[DataAttachment]:
    """从 ToolMessage.artifact 收集 DataAttachment。"""
    attachments: list[DataAttachment] = []
    for msg in tool_messages:
        artifact = getattr(msg, "artifact", None)
        if artifact and isinstance(artifact, dict):
            # 确保有必要字段
            attachment: DataAttachment = {
                "id": artifact.get("id", str(uuid.uuid4())),
                "type": artifact.get("type", "json"),
                "title": artifact.get("title", ""),
                "content": artifact.get("content", ""),
            }
            attachments.append(attachment)
    return attachments


async def run_agent(
    *,
    system_prompt: str = "",
    guidance_prompt: str = "",
    model_config: dict | None = None,
    tool_names: list[str] | None = None,
    input_text: str,
    upstream_context: str | None = None,
    max_iterations: int = MAX_ITERATIONS,
) -> AsyncGenerator[AgentEvent, None]:
    """运行单个 Agent 的 ReAct 循环。

    Yields AgentEvent:
        - type="streaming_delta": {"delta": str}
        - type="tool_called": {"tool_name": str, "args": dict}
        - type="tool_result": {"tool_name": str, "content": str}
        - type="completed": {"output": str, "data_attachments": list}
        - type="error": {"message": str}
    """
    # 1. 创建 LLM + 绑定工具
    llm = create_llm(model_config)
    tools = get_tools(tool_names) if tool_names else []
    tool_map = {t.name: t for t in tools}

    llm_with_tools = llm.bind_tools(tools) if tools else llm

    # 2. 构建初始 messages
    messages = _build_messages(system_prompt, guidance_prompt, input_text, upstream_context)

    # 3. 收集所有工具返回的 ToolMessage（用于 data_attachments 提取）
    all_tool_messages: list[ToolMessage] = []

    # 4. ReAct 循环
    for _iteration in range(max_iterations):
        # 流式调用 LLM
        chunks: list[BaseMessage] = []
        try:
            async for chunk in llm_with_tools.astream(messages):
                chunks.append(chunk)
                # 文本 delta
                if chunk.content and isinstance(chunk.content, str):
                    yield AgentEvent(type="streaming_delta", data={"delta": chunk.content})
        except Exception as e:
            yield AgentEvent(type="error", data={"message": f"LLM 调用失败: {e}"})
            return

        # 聚合 chunks 为完整 AIMessage
        if not chunks:
            yield AgentEvent(type="error", data={"message": "LLM 返回空响应"})
            return

        full_msg = chunks[0]
        for c in chunks[1:]:
            full_msg = full_msg + c  # type: ignore[operator]

        messages.append(full_msg)

        # 没有 tool_calls → 结束
        if not full_msg.tool_calls:
            output = full_msg.content if isinstance(full_msg.content, str) else str(full_msg.content)
            data_attachments = _collect_data_attachments(all_tool_messages)
            yield AgentEvent(
                type="completed",
                data={"output": output, "data_attachments": data_attachments},
            )
            return

        # 执行工具调用
        for tc in full_msg.tool_calls:
            tool_name = tc["name"]
            tool_args = tc["args"]

            yield AgentEvent(type="tool_called", data={"tool_name": tool_name, "args": tool_args})

            tool = tool_map.get(tool_name)
            if tool is None:
                tool_msg = ToolMessage(
                    content=f"工具 {tool_name} 未找到，请使用已注册的工具。",
                    tool_call_id=tc["id"],
                )
            else:
                tool_msg = await _execute_tool_with_retry(tool, tc)

            messages.append(tool_msg)
            all_tool_messages.append(tool_msg)

            yield AgentEvent(
                type="tool_result",
                data={"tool_name": tool_name, "content": tool_msg.content[:200] if tool_msg.content else ""},
            )

    # max_iterations 耗尽
    last_content = ""
    for msg in reversed(messages):
        if isinstance(msg, AIMessage) and msg.content:
            last_content = msg.content if isinstance(msg.content, str) else str(msg.content)
            break

    data_attachments = _collect_data_attachments(all_tool_messages)
    yield AgentEvent(
        type="completed",
        data={
            "output": last_content or "Agent 达到最大迭代次数，强制终止。",
            "data_attachments": data_attachments,
        },
    )
