from __future__ import annotations

import logging
from typing import Any

from langchain_core.tools import BaseTool

logger = logging.getLogger(__name__)


def _detect_transport(uri: str) -> str:
    """根据 URI 推断 MCP transport 类型。"""
    if uri.startswith(("http://", "https://")):
        return "streamable_http"
    return "stdio"


def build_mcp_server_config(mcp_sources: list[dict[str, Any]]) -> dict[str, Any]:
    """从 tool_sources 中提取 type=mcp 的配置项，构建 MultiServerMCPClient 配置字典。

    返回格式::

        {
            "server_name": {
                "transport": "streamable_http",
                "url": "http://...",
            },
        }
    """
    config: dict[str, Any] = {}

    for i, source in enumerate(mcp_sources):
        if source.get("type") != "mcp":
            continue

        uri = source["uri"]
        transport = _detect_transport(uri)
        server_name = f"mcp_{i}_{uri.split('/')[-1]}" if "/" in uri else f"mcp_{i}"

        if transport in ("streamable_http", "http", "sse"):
            config[server_name] = {
                "transport": transport,
                "url": uri,
            }
        else:
            # stdio: uri 作为 command
            config[server_name] = {
                "transport": "stdio",
                "command": uri,
            }

    return config


async def create_mcp_client(mcp_sources: list[dict[str, Any]]) -> Any:
    """创建 MultiServerMCPClient 实例。

    返回类型为 MultiServerMCPClient，作为 async context manager 使用::

        async with await create_mcp_client(sources) as client:
            tools = client.get_tools()
    """
    from langchain_mcp_adapters.client import MultiServerMCPClient

    server_config = build_mcp_server_config(mcp_sources)
    if not server_config:
        msg = "没有找到有效的 MCP 工具源配置"
        raise ValueError(msg)

    return MultiServerMCPClient(server_config)


def get_mcp_tools(
    client: Any,
    *,
    filter_names: set[str] | None = None,
) -> list[BaseTool]:
    """从 MultiServerMCPClient 获取工具列表，可选按名称过滤。"""
    tools: list[BaseTool] = client.get_tools()
    if filter_names is not None:
        tools = [t for t in tools if t.name in filter_names]
    return tools
