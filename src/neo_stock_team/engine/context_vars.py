"""Workflow 执行上下文变量。

通过 contextvars.ContextVar 在整个 workflow 执行任务树中传递 owner_id，
无需修改每个函数签名即可支持全局默认模型查询。
"""
from __future__ import annotations

import contextvars

#: 当前执行 workflow 的用户 ID，在 execute_workflow 入口处设置
WORKFLOW_OWNER_ID: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "workflow_owner_id", default=None
)
