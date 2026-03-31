"""M2.5 — 上下文压缩：集成 langmem Short Term Memory。

当 ReAct 循环中消息累积超过阈值时，自动压缩旧消息为摘要。
"""

import logging

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import BaseMessage
from langmem.short_term import RunningSummary, SummarizationResult, summarize_messages

logger = logging.getLogger(__name__)

# 默认阈值（基于典型 128k 上下文窗口模型）
DEFAULT_MAX_TOKENS = 64000  # 上下文窗口 50%
DEFAULT_MAX_TOKENS_BEFORE_SUMMARY = 89600  # 上下文窗口 70%
DEFAULT_MAX_SUMMARY_TOKENS = 512


def compress_messages(
    messages: list[BaseMessage],
    *,
    model: BaseChatModel,
    running_summary: RunningSummary | None = None,
    max_tokens: int = DEFAULT_MAX_TOKENS,
    max_tokens_before_summary: int = DEFAULT_MAX_TOKENS_BEFORE_SUMMARY,
    max_summary_tokens: int = DEFAULT_MAX_SUMMARY_TOKENS,
) -> SummarizationResult:
    """对消息列表进行上下文压缩。

    返回 SummarizationResult:
        - .messages: 压缩后的消息列表（[system] + [summary] + [recent]）
        - .running_summary: 更新后的 RunningSummary（下次复用）
    """
    result = summarize_messages(
        messages,
        running_summary=running_summary,
        model=model,
        max_tokens=max_tokens,
        max_tokens_before_summary=max_tokens_before_summary,
        max_summary_tokens=max_summary_tokens,
    )

    if result.running_summary and result.running_summary != running_summary:
        logger.info("上下文已压缩，摘要长度: %d 字符", len(result.running_summary.summary))

    return result
