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

    excluded_keys = {_tool_source_key(source) for source in (excluded_tool_sources or [])}

    for index, source in enumerate(tool_sources):
        if _tool_source_key(source) in excluded_keys:
            continue
        source_type = source.get("type")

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
            mcp_tools = mcp_client.get_tools(server_name=server_name)
            if inspect.isawaitable(mcp_tools):
                mcp_tools = await mcp_tools
            allowed = source.get("tools")
            if allowed is not None:
                allowed_set = set(allowed)
                mcp_tools = [
                    t for t in mcp_tools if strip_mcp_tool_prefix(server_name, t.name) in allowed_set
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
