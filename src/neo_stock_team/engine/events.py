from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from collections.abc import Callable
from typing import Any

logger = logging.getLogger(__name__)

# 事件类型常量
AGENT_LLM_START = "agent.llm_start"
AGENT_STREAMING_DELTA = "agent.streaming_delta"
AGENT_LLM_END = "agent.llm_end"
AGENT_TOOL_CALLING = "agent.tool_calling"
AGENT_TOOL_RESULT = "agent.tool_result"
AGENT_COMPLETED = "agent.completed"

# Department 级事件
DEPARTMENT_START = "department.start"
DEPARTMENT_MEMBER_START = "department.member_start"
DEPARTMENT_MEMBER_COMPLETED = "department.member_completed"
DEPARTMENT_MANAGER_START = "department.manager_start"
DEPARTMENT_COMPLETED = "department.completed"

# Debate 模式事件
DEBATE_ROUND_START = "debate.round_start"
DEBATE_JUDGE_EVALUATION = "debate.judge_evaluation"
DEBATE_JUDGE_VERDICT = "debate.judge_verdict"

Callback = Callable[[dict[str, Any]], Any]


class EventEmitter:
    """内存中简单 pub/sub 事件发射器，支持 sync/async callback。"""

    def __init__(self) -> None:
        self._listeners: dict[str, list[Callback]] = defaultdict(list)

    def subscribe(self, event_type: str, callback: Callback) -> None:
        self._listeners[event_type].append(callback)

    def emit(self, event_type: str, data: dict[str, Any]) -> None:
        for cb in self._listeners.get(event_type, []):
            try:
                result = cb(data)
                if asyncio.iscoroutine(result):
                    # async callback 必须在已有事件循环中调度
                    try:
                        loop = asyncio.get_running_loop()
                        loop.create_task(result)
                    except RuntimeError:
                        # 无事件循环（不应出现在正常使用路径）——记录警告，丢弃 coroutine
                        logger.warning(
                            "EventEmitter: async callback for %s called outside event loop, skipping",
                            event_type,
                        )
                        result.close()  # 避免 RuntimeWarning: coroutine was never awaited
            except Exception:
                logger.exception("EventEmitter callback error for %s", event_type)
