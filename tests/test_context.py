"""上下文压缩测试。"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

from langchain_core.messages import AIMessage, HumanMessage

from neo_stock_team.engine.context import compress_messages, count_message_tokens


def test_count_message_tokens():
    """count_message_tokens 正确估算 token 数。"""
    messages = [
        HumanMessage(content="Hello, how are you?"),
        AIMessage(content="I'm doing well, thank you!"),
    ]
    tokens = count_message_tokens(messages)
    assert tokens > 0
    assert isinstance(tokens, int)


def test_count_message_tokens_empty():
    """空消息列表返回 0。"""
    assert count_message_tokens([]) == 0


async def test_compress_messages_calls_summarize():
    """compress_messages 正确封装 langmem summarize_messages。"""
    from langmem.short_term import RunningSummary, SummarizationResult

    messages = [
        HumanMessage(content="分析平安银行基本面"),
        AIMessage(content="平安银行是一家大型商业银行..." * 50),
    ]
    model = MagicMock()

    mock_result = SummarizationResult(
        messages=[HumanMessage(content="[摘要] 平安银行分析")],
        running_summary=RunningSummary(
            summary="平安银行基本面分析摘要",
            summarized_message_ids=[],
            last_summarized_message_id=None,
        ),
    )

    with patch("neo_stock_team.engine.context.summarize_messages", return_value=mock_result) as mock_fn:
        result = await compress_messages(
            messages,
            running_summary=None,
            model=model,
            max_tokens=2000,
            max_tokens_before_summary=2800,
        )

        mock_fn.assert_called_once()
        call_kwargs = mock_fn.call_args
        assert call_kwargs[1]["max_tokens"] == 2000
        assert call_kwargs[1]["max_tokens_before_summary"] == 2800
        assert call_kwargs[1]["max_summary_tokens"] == 512

    assert result.running_summary is not None
    assert result.running_summary.summary == "平安银行基本面分析摘要"


async def test_compress_messages_with_existing_summary():
    """已有 running_summary 时传递给 summarize_messages。"""
    from langmem.short_term import RunningSummary, SummarizationResult

    existing_summary = RunningSummary(
        summary="之前的摘要",
        summarized_message_ids=["msg1"],
        last_summarized_message_id="msg1",
    )

    messages = [HumanMessage(content="继续分析")]
    model = MagicMock()

    mock_result = SummarizationResult(
        messages=messages,
        running_summary=RunningSummary(
            summary="更新后的摘要",
            summarized_message_ids=["msg1", "msg2"],
            last_summarized_message_id="msg2",
        ),
    )

    with patch("neo_stock_team.engine.context.summarize_messages", return_value=mock_result) as mock_fn:
        result = await compress_messages(
            messages,
            running_summary=existing_summary,
            model=model,
        )

        call_kwargs = mock_fn.call_args
        assert call_kwargs[1]["running_summary"] is existing_summary

    assert result.running_summary.summary == "更新后的摘要"
