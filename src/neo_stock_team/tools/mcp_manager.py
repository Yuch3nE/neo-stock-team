from __future__ import annotations

import hashlib
import inspect
import json
import time
from typing import Any

from neo_stock_team.models.mcp_server import MCPServer
from neo_stock_team.repositories.mcp_server import get_mcp_server
from neo_stock_team.utils.crypto import decrypt_api_key, encrypt_api_key


def get_mcp_source_server_name(source: dict[str, Any], *, index: int) -> str:
    """根据工具源生成稳定的运行时 server_name。"""
    if source.get("mcp_server_id"):
        payload = f"ref:{source['mcp_server_id']}"
        return f"mcp_ref_{hashlib.sha1(payload.encode()).hexdigest()[:10]}"
    uri = source.get("uri") or f"inline:{index}"
    return f"mcp_inline_{hashlib.sha1(str(uri).encode()).hexdigest()[:10]}"


def strip_mcp_tool_prefix(server_name: str, tool_name: str) -> str:
    prefix = f"{server_name}_"
    if tool_name.startswith(prefix):
        return tool_name[len(prefix) :]
    return tool_name


def _serialize_secret_payload(payload: dict[str, str] | None, secret_key: str) -> str | None:
    if not payload:
        return None
    return encrypt_api_key(json.dumps(payload, ensure_ascii=False), secret_key)


def _deserialize_secret_payload(payload: str | None, secret_key: str) -> dict[str, str] | None:
    if not payload:
        return None
    plain = decrypt_api_key(payload, secret_key)
    try:
        result = json.loads(plain)
    except (json.JSONDecodeError, TypeError) as exc:
        raise ValueError("MCP 服务加密字段解密后 JSON 解析失败") from exc
    if not isinstance(result, dict):
        raise ValueError("MCP 服务加密字段解密后数据格式不正确，期望 dict")
    return result


def encrypt_mcp_payload(payload: dict[str, str] | None, secret_key: str) -> str | None:
    return _serialize_secret_payload(payload, secret_key)


def decrypt_mcp_payload(payload: str | None, secret_key: str) -> dict[str, str] | None:
    return _deserialize_secret_payload(payload, secret_key)


def _tool_input_schema(tool: Any) -> dict[str, Any] | None:
    args_schema = getattr(tool, "args_schema", None)
    if args_schema is not None and hasattr(args_schema, "model_json_schema"):
        return args_schema.model_json_schema()
    if hasattr(tool, "input_schema"):
        schema = getattr(tool, "input_schema")
        if isinstance(schema, dict):
            return schema
    return None


def serialize_mcp_tools(tools: list[Any]) -> list[dict[str, Any]]:
    return [
        {
            "name": getattr(tool, "name", ""),
            "description": getattr(tool, "description", None),
            "input_schema": _tool_input_schema(tool),
        }
        for tool in tools
    ]


def _transport_to_client(transport_type: str) -> str:
    if transport_type == "streamable_http":
        return "http"
    return transport_type


def _build_registered_server_config(server: MCPServer, secret_key: str) -> dict[str, Any]:
    transport = _transport_to_client(server.transport_type)
    if transport in {"http", "sse"}:
        config: dict[str, Any] = {
            "transport": transport,
            "url": server.uri,
        }
        headers = decrypt_mcp_payload(server.headers_encrypted, secret_key)
        if headers:
            config["headers"] = headers
        return config
    config = {
        "transport": "stdio",
        "command": server.command,
    }
    if server.args_json:
        config["args"] = server.args_json
    env = decrypt_mcp_payload(server.env_encrypted, secret_key)
    if env:
        config["env"] = env
    return config


def _detect_inline_transport(uri: str) -> str:
    if uri.startswith(("http://", "https://")):
        return "http"
    return "stdio"


def _build_inline_server_config(source: dict[str, Any]) -> dict[str, Any]:
    uri = source["uri"]
    transport = _detect_inline_transport(uri)
    if transport == "http":
        return {"transport": "http", "url": uri}
    return {"transport": "stdio", "command": uri}


async def build_workflow_mcp_client(tool_sources: list[dict[str, Any]], session, *, owner_id: str, secret_key: str):
    from langchain_mcp_adapters.client import MultiServerMCPClient

    connections: dict[str, Any] = {}
    for index, source in enumerate(tool_sources):
        if source.get("type") != "mcp":
            continue
        server_name = get_mcp_source_server_name(source, index=index)
        if server_name in connections:
            continue
        if source.get("mcp_server_id"):
            server = await get_mcp_server(session, source["mcp_server_id"], owner_id=owner_id)
            if server is None:
                raise ValueError(f"MCP 服务不存在: {source['mcp_server_id']}")
            if not server.is_active:
                raise ValueError(f"MCP 服务已停用: {server.name}")
            connections[server_name] = _build_registered_server_config(server, secret_key)
        elif source.get("uri"):
            connections[server_name] = _build_inline_server_config(source)

    if not connections:
        return None
    return MultiServerMCPClient(connections, tool_name_prefix=True)


async def _get_client_tools(client: Any, server_name: str) -> list[Any]:
    result = client.get_tools(server_name=server_name)
    if inspect.isawaitable(result):
        return await result
    return result


async def test_mcp_server_connection(server: MCPServer, *, secret_key: str) -> dict[str, Any]:
    from langchain_mcp_adapters.client import MultiServerMCPClient

    server_name = get_mcp_source_server_name({"type": "mcp", "mcp_server_id": server.id}, index=0)
    client = MultiServerMCPClient(
        {server_name: _build_registered_server_config(server, secret_key)},
        tool_name_prefix=False,
    )
    try:
        tools = await _get_client_tools(client, server_name)
        return {"success": True, "tools": serialize_mcp_tools(tools), "error_message": None}
    except Exception as exc:
        return {"success": False, "tools": [], "error_message": str(exc)}


async def invoke_mcp_tool(
    server: MCPServer,
    tool_name: str,
    args: dict[str, Any],
    *,
    secret_key: str,
) -> dict[str, Any]:
    from langchain_mcp_adapters.client import MultiServerMCPClient

    server_name = get_mcp_source_server_name({"type": "mcp", "mcp_server_id": server.id}, index=0)
    client = MultiServerMCPClient(
        {server_name: _build_registered_server_config(server, secret_key)},
        tool_name_prefix=False,
    )
    started = time.perf_counter()
    try:
        tools = await _get_client_tools(client, server_name)
        tool = next((item for item in tools if getattr(item, "name", None) == tool_name), None)
        if tool is None:
            raise ValueError(f"工具不存在: {tool_name}")
        if hasattr(tool, "ainvoke"):
            result = await tool.ainvoke(args)
        else:
            result = tool.invoke(args)
        return {
            "success": True,
            "duration_ms": int((time.perf_counter() - started) * 1000),
            "result": result,
            "error_message": None,
        }
    except Exception as exc:
        return {
            "success": False,
            "duration_ms": int((time.perf_counter() - started) * 1000),
            "result": None,
            "error_message": str(exc),
        }


test_mcp_server_connection.__test__ = False
