"""EventBus 单元测试。"""

from __future__ import annotations

import asyncio

import pytest

from neo_stock_team.engine.events import EventBus


@pytest.mark.asyncio
async def test_register_and_consume():
    """注册 → 发布 3 条事件 → consume 全部收到。"""
    bus = EventBus()
    q = bus.register("run-1")

    await bus.publish("run-1", {"seq": 1, "event_type": "test", "data": {}})
    await bus.publish("run-1", {"seq": 2, "event_type": "test", "data": {}})
    await bus.publish("run-1", {"seq": 3, "event_type": "test", "data": {}})
    await bus.close_channel("run-1")

    collected = []
    async for event in bus.consume(q):
        collected.append(event)

    assert len(collected) == 3
    assert [e["seq"] for e in collected] == [1, 2, 3]


@pytest.mark.asyncio
async def test_multiple_subscribers():
    """同一 workflow_run_id 两个订阅者均能收到同一事件。"""
    bus = EventBus()
    q1 = bus.register("run-multi")
    q2 = bus.register("run-multi")

    await bus.publish("run-multi", {"seq": 10, "event_type": "ping", "data": {}})
    await bus.close_channel("run-multi")

    events1 = []
    async for e in bus.consume(q1):
        events1.append(e)

    events2 = []
    async for e in bus.consume(q2):
        events2.append(e)

    assert len(events1) == 1
    assert len(events2) == 1
    assert events1[0]["seq"] == 10
    assert events2[0]["seq"] == 10


@pytest.mark.asyncio
async def test_unregister_stops_delivery():
    """unregister 后队列不再收到后续事件。"""
    bus = EventBus()
    q = bus.register("run-unreg")

    await bus.publish("run-unreg", {"seq": 1, "event_type": "a", "data": {}})
    bus.unregister("run-unreg", q)
    await bus.publish("run-unreg", {"seq": 2, "event_type": "b", "data": {}})

    # 关闭频道（队列已 unregister，不会发哨兵）
    await bus.close_channel("run-unreg")

    assert q.qsize() == 1  # 只有 seq=1 的事件
    item = await q.get()
    assert item["seq"] == 1


@pytest.mark.asyncio
async def test_publish_no_subscribers():
    """无订阅者时 publish 不报错。"""
    bus = EventBus()
    # 不应抛出任何异常
    await bus.publish("run-nobody", {"seq": 1})
    await bus.close_channel("run-nobody")


@pytest.mark.asyncio
async def test_consume_exits_after_close():
    """close_channel 后 consume 正常退出（不阻塞）。"""
    bus = EventBus()
    q = bus.register("run-close")

    await bus.publish("run-close", {"seq": 1, "event_type": "x", "data": {}})

    async def _producer():
        await asyncio.sleep(0.01)
        await bus.close_channel("run-close")

    asyncio.create_task(_producer())

    count = 0
    async for _ in bus.consume(q):
        count += 1

    assert count == 1
