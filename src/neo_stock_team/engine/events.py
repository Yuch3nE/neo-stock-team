from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from collections.abc import AsyncIterator, Callable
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

    async def aemit(self, event_type: str, data: dict[str, Any]) -> None:
        """异步版本的 emit，await 所有 async callback，确保事件即时发送。"""
        for cb in self._listeners.get(event_type, []):
            try:
                result = cb(data)
                if asyncio.iscoroutine(result):
                    await result
            except Exception:
                logger.exception("EventEmitter async callback error for %s", event_type)


class DepartmentEventEmitter:
    """包装 EventEmitter，自动为所有事件注入 department 上下文信息。"""

    def __init__(
        self,
        inner: EventEmitter,
        department_id: str,
        department_name: str = "",
        step_id: str | None = None,
    ) -> None:
        self._inner = inner
        self._department_id = department_id
        self._department_name = department_name
        self._step_id = step_id

    def _enrich(self, data: dict[str, Any]) -> dict[str, Any]:
        enriched = {
            "department_id": self._department_id,
            "department_name": self._department_name,
            **({"step_id": self._step_id} if self._step_id else {}),
            **data,
        }
        return enriched

    def emit(self, event_type: str, data: dict[str, Any]) -> None:
        self._inner.emit(event_type, self._enrich(data))

    async def aemit(self, event_type: str, data: dict[str, Any]) -> None:
        await self._inner.aemit(event_type, self._enrich(data))

    def subscribe(self, event_type: str, callback: Callback) -> None:
        self._inner.subscribe(event_type, callback)


# ---------------------------------------------------------------------------
# 进程内事件总线（一期：asyncio.Queue；二期替换为 Redis Pub/Sub）
# ---------------------------------------------------------------------------

_CLOSE_SENTINEL: object = object()


class EventBus:
    """进程内 SSE 事件分发总线。

    每次 Workflow 运行对应一个 channel（workflow_run_id），SSE 端点注册订阅队列后
    由 executor 发布事件。支持多个并发订阅者（多个 SSE 客户端连接同一 run）。

    设计文档 §14.3。
    """

    def __init__(self) -> None:
        self._channels: dict[str, list[asyncio.Queue[Any]]] = defaultdict(list)

    # ------------------------------------------------------------------
    # 订阅管理
    # ------------------------------------------------------------------

    def register(self, workflow_run_id: str) -> asyncio.Queue[Any]:
        """注册新的 SSE 订阅队列。

        必须在调用 replay_history 之前注册，确保回放期间产生的新事件不丢失。
        该方法为同步，可在非 async 上下文中调用。
        """
        q: asyncio.Queue[Any] = asyncio.Queue()
        self._channels[workflow_run_id].append(q)
        logger.debug("EventBus: registered queue for workflow_run_id=%s", workflow_run_id)
        return q

    def unregister(self, workflow_run_id: str, queue: asyncio.Queue[Any]) -> None:
        """移除单个订阅队列。"""
        queues = self._channels.get(workflow_run_id)
        if queues and queue in queues:
            queues.remove(queue)
            if not queues:
                del self._channels[workflow_run_id]
        logger.debug("EventBus: unregistered queue for workflow_run_id=%s", workflow_run_id)

    # ------------------------------------------------------------------
    # 发布 / 关闭
    # ------------------------------------------------------------------

    async def publish(self, workflow_run_id: str, event: dict[str, Any]) -> None:
        """发布事件到该 workflow_run_id 的所有订阅队列。"""
        queues = self._channels.get(workflow_run_id)
        if not queues:
            return
        for q in list(queues):
            await q.put(event)

    async def close_channel(self, workflow_run_id: str) -> None:
        """向所有订阅队列发送关闭哨兵，通知消费者退出。"""
        queues = self._channels.get(workflow_run_id)
        if not queues:
            return
        for q in list(queues):
            await q.put(_CLOSE_SENTINEL)
        logger.debug("EventBus: closed channel for workflow_run_id=%s", workflow_run_id)

    # ------------------------------------------------------------------
    # 消费
    # ------------------------------------------------------------------

    async def consume(self, queue: asyncio.Queue[Any]) -> AsyncIterator[dict[str, Any]]:
        """持续消费队列事件，直到收到关闭哨兵后退出。"""
        while True:
            item = await queue.get()
            if item is _CLOSE_SENTINEL:
                break
            yield item


# 全局单例，进程内共享
event_bus = EventBus()
