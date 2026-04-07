from __future__ import annotations

import inspect
import json
import logging
from typing import TYPE_CHECKING, Any

from langchain_core.tools import BaseTool

from neo_stock_team.repositories.api_tool import get_api_tool
from neo_stock_team.tools.api_wrapper import build_dynamic_api_tool
from neo_stock_team.tools.mcp_manager import get_mcp_source_server_name, strip_mcp_tool_prefix

if TYPE_CHECKING:
    from langchain_mcp_adapters.client import MultiServerMCPClient
    from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

_TOOL_REGISTRY: dict[str, BaseTool] = {}
_SENTINEL = object()  # 用于 excluded_mcp_servers.get() 的缺省哨兵值


def _tool_source_key(source: dict[str, Any]) -> str:
    return json.dumps(source, ensure_ascii=False, sort_keys=True)


def register_tool(tool: BaseTool) -> None:
    """将工具注册到全局注册表。"""
    _TOOL_REGISTRY[tool.name] = tool


def get_tool(name: str) -> BaseTool | None:
    """按名称查找已注册工具。"""
    return _TOOL_REGISTRY.get(name)


def list_tools() -> list[str]:
    """列出所有已注册工具名。"""
    return list(_TOOL_REGISTRY.keys())


async def resolve_tool_sources(
    tool_sources: list[dict[str, Any]],
    *,
    session: AsyncSession | None = None,
    mcp_client: MultiServerMCPClient | None = None,
    excluded_tool_sources: list[dict[str, Any]] | None = None,
) -> list[BaseTool]:
    """统一解析 tool_sources 为 BaseTool 列表。

    - type=local: 从本地注册表查找
    - type=mcp: 从 MultiServerMCPClient 获取工具
    - type=api: 从数据库加载 API 工具并动态包装
    - type=skill: 二期，跳过并警告
    """
    tools: list[BaseTool] = []

    # 非 MCP 工具：整条 source 条目级别排除（key 完全匹配）
    excluded_non_mcp_keys: set[str] = set()
    # MCP 工具：server_id → None（整台服务器全排除）或 set[str]（仅排除指定工具名）
    excluded_mcp_servers: dict[str, set[str] | None] = {}

    for excl_source in excluded_tool_sources or []:
        if excl_source.get("type") == "mcp":
            server_id = excl_source.get("mcp_server_id") or excl_source.get("uri") or ""
            tool_names: list[str] | None = excl_source.get("tools")
            if tool_names:
                # 仅排除该服务器中特定工具
                if excluded_mcp_servers.get(server_id) is None and server_id in excluded_mcp_servers:
                    pass  # 已经是整台排除，不降级
                else:
                    if server_id not in excluded_mcp_servers:
                        excluded_mcp_servers[server_id] = set()
                    cast_set: set[str] = excluded_mcp_servers[server_id]  # type: ignore[assignment]
                    cast_set.update(tool_names)
            else:
                # 整台服务器全排除
                excluded_mcp_servers[server_id] = None
        else:
            excluded_non_mcp_keys.add(_tool_source_key(excl_source))

    for index, source in enumerate(tool_sources):
        source_type = source.get("type")

        if source_type != "mcp" and _tool_source_key(source) in excluded_non_mcp_keys:
            continue

        if source_type == "local":
            name = source["name"]
            tool = get_tool(name)
            if tool is None:
                logger.warning("本地工具 %r 未注册，跳过", name)
            else:
                tools.append(tool)

        elif source_type == "mcp":
            if mcp_client is None:
                logger.warning(
                    "MCP 工具源需要 mcp_client，但未提供，跳过: %s",
                    source.get("mcp_server_id") or source.get("uri"),
                )
                continue
            server_name = get_mcp_source_server_name(source, index=index)
            mcp_server_id = source.get("mcp_server_id") or source.get("uri") or ""
            server_exclusion = excluded_mcp_servers.get(mcp_server_id, _SENTINEL)
            if server_exclusion is None:
                # 整台服务器全排除
                continue
            mcp_tools = mcp_client.get_tools(server_name=server_name)
            if inspect.isawaitable(mcp_tools):
                mcp_tools = await mcp_tools
            allowed = source.get("tools")
            if allowed is not None:
                allowed_set = set(allowed)
                mcp_tools = [
                    t for t in mcp_tools if strip_mcp_tool_prefix(server_name, t.name) in allowed_set
                ]
            if isinstance(server_exclusion, set):
                # Per-tool 排除
                mcp_tools = [
                    t for t in mcp_tools if strip_mcp_tool_prefix(server_name, t.name) not in server_exclusion
                ]
            tools.extend(mcp_tools)

        elif source_type == "api":
            if session is None:
                raise ValueError("解析 API 工具源时必须提供数据库 session")
            tool_id = source["api_tool_id"]
            api_tool = await get_api_tool(session, tool_id)
            if api_tool is None:
                raise ValueError(f"API 工具不存在: {tool_id}")
            if not api_tool.is_active:
                raise ValueError(f"API 工具已禁用: {api_tool.name}")
            tools.append(build_dynamic_api_tool(api_tool))

        elif source_type == "skill":
            logger.warning("Skill Pack 工具源为二期功能，跳过: skill_id=%s", source.get("skill_id"))

        else:
            logger.warning("未知工具源类型: %r，跳过", source_type)

    return tools
