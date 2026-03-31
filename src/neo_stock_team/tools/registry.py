"""M2.2 — 工具注册表：注册、查找、列出可用工具。"""

from langchain_core.tools import BaseTool

_registry: dict[str, BaseTool] = {}


def register_tool(tool: BaseTool) -> None:
    """注册一个工具到全局注册表。"""
    _registry[tool.name] = tool


def get_tool(name: str) -> BaseTool:
    """按名称查找工具，不存在则抛 KeyError。"""
    if name not in _registry:
        raise KeyError(f"工具未注册: {name}")
    return _registry[name]


def get_tools(names: list[str]) -> list[BaseTool]:
    """批量按名称查找工具。"""
    return [get_tool(n) for n in names]


def list_tool_names() -> list[str]:
    """列出所有已注册工具的名称。"""
    return list(_registry.keys())


def clear_registry() -> None:
    """清空注册表（用于测试）。"""
    _registry.clear()
