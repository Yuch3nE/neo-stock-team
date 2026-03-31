from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING

from langchain_core.messages import BaseMessage
from langchain_core.messages.utils import count_tokens_approximately
from langmem.short_term import RunningSummary, SummarizationResult, summarize_messages

if TYPE_CHECKING:
    from langchain_core.language_models import BaseChatModel


def count_message_tokens(messages: list[BaseMessage]) -> int:
    """估算消息列表的 token 数。"""
    return count_tokens_approximately(messages)


async def compress_messages(
    messages: list[BaseMessage],
    running_summary: RunningSummary | None,
    model: BaseChatModel,
    *,
    max_tokens: int | None = None,
    max_tokens_before_summary: int | None = None,
    max_summary_tokens: int = 512,
) -> SummarizationResult:
    """封装 langmem summarize_messages，在异步环境中通过 to_thread 调用。

    参数按照 design.md §9.2：
    - max_tokens: 模型窗口的 50%（压缩目标）
    - max_tokens_before_summary: 模型窗口的 70%（触发阈值）
    - max_summary_tokens: 512
    """
    result: SummarizationResult = await asyncio.to_thread(
        summarize_messages,
        messages,
        running_summary=running_summary,
        model=model,
        max_tokens=max_tokens,
        max_tokens_before_summary=max_tokens_before_summary,
        max_summary_tokens=max_summary_tokens,
    )
    return result
