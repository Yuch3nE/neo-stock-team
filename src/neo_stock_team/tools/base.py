from __future__ import annotations

import functools
from collections.abc import Callable
from typing import Any

from langchain_core.tools import BaseTool
from langchain_core.tools import tool as langchain_tool


def data_source_tool(
    data_type: str = "json",
    title: str | None = None,
) -> Callable[[Callable[..., Any]], BaseTool]:
    """装饰器：标记工具返回值为结构化数据，系统自动收集为 data_attachments。

    使用方式::

        @data_source_tool(data_type="table", title="历史行情")
        def get_stock_history(symbol: str, days: int = 90) -> str:
            \"\"\"获取股票历史行情数据\"\"\"
            ...

    装饰后的 Tool 对象具有额外属性：
    - ``is_data_source = True``
    - ``data_type`` — 数据类型
    - ``data_title`` — 数据标题（默认使用函数名）
    """

    def decorator(func: Callable[..., Any]) -> BaseTool:
        # 先用 langchain @tool 装饰器创建标准 BaseTool
        lc_tool = langchain_tool(func)

        # 附加 data_source 属性（Pydantic v2 StructuredTool 不允许直接 setattr）
        object.__setattr__(lc_tool, "is_data_source", True)
        object.__setattr__(lc_tool, "data_type", data_type)
        object.__setattr__(lc_tool, "data_title", title or func.__name__)

        functools.update_wrapper(lc_tool, func)
        return lc_tool

    return decorator
