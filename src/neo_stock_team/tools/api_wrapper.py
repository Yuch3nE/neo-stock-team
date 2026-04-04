from __future__ import annotations

import base64
import ipaddress
import os
import re
import socket
import time
from typing import Any
from urllib.parse import quote, urlparse

import httpx
from langchain_core.tools import BaseTool
from pydantic import BaseModel, ConfigDict, Field, create_model

from neo_stock_team.models.api_tool import APITool

_PLACEHOLDER_PATTERN = re.compile(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}")


def _resolve_required_arg(args: dict[str, Any], key: str) -> Any:
    if key not in args:
        raise ValueError(f"缺少必填参数: {key}")
    return args[key]


def _render_url_template(template: str, args: dict[str, Any]) -> str:
    def _replace(match: re.Match[str]) -> str:
        value = _resolve_required_arg(args, match.group(1))
        return quote(str(value), safe="")

    return _PLACEHOLDER_PATTERN.sub(_replace, template)


def _resolve_auth_parts(
    auth_type: str | None,
    auth_config: dict[str, Any] | None,
) -> tuple[dict[str, str], dict[str, Any]]:
    auth_kind = auth_type or "none"
    config = auth_config or {}
    headers: dict[str, str] = {}
    query_params: dict[str, Any] = {}

    if auth_kind == "none":
        return headers, query_params

    if auth_kind == "bearer":
        token_env = config.get("token_env")
        token = os.getenv(token_env or "")
        if not token:
            raise ValueError(f"Bearer Token 环境变量不存在或为空: {token_env}")
        headers["Authorization"] = f"Bearer {token}"
        return headers, query_params

    if auth_kind == "api_key":
        key_env = config.get("key_env")
        api_key = os.getenv(key_env or "")
        if not api_key:
            raise ValueError(f"API Key 环境变量不存在或为空: {key_env}")
        if config.get("query_param"):
            query_params[str(config["query_param"])] = api_key
        else:
            headers[str(config.get("header") or "X-API-Key")] = api_key
        return headers, query_params

    if auth_kind == "basic":
        username_env = config.get("username_env")
        password_env = config.get("password_env")
        username = os.getenv(username_env or "")
        password = os.getenv(password_env or "")
        if not username or not password:
            raise ValueError("Basic 认证环境变量不存在或为空")
        token = base64.b64encode(f"{username}:{password}".encode()).decode("ascii")
        headers["Authorization"] = f"Basic {token}"
        return headers, query_params

    raise ValueError(f"不支持的认证类型: {auth_kind}")


def _is_blocked_ip(address: str) -> bool:
    ip = ipaddress.ip_address(address)
    return (
        ip.is_loopback
        or ip.is_private
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_external_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("SSRF 防护：仅允许 http/https URL")
    if not parsed.hostname:
        raise ValueError("SSRF 防护：URL 缺少主机名")
    hostname = parsed.hostname.strip().lower()
    if hostname == "localhost":
        raise ValueError("SSRF 防护：禁止访问 localhost")

    try:
        if _is_blocked_ip(hostname):
            raise ValueError(f"SSRF 防护：禁止访问内网地址 {hostname}")
        return
    except ValueError as exc:
        if "SSRF 防护" in str(exc):
            raise
    except Exception:
        pass

    try:
        records = socket.getaddrinfo(hostname, parsed.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise ValueError(f"DNS 解析失败: {hostname}") from exc

    addresses = {record[4][0] for record in records if record[4]}
    for address in addresses:
        if _is_blocked_ip(address):
            raise ValueError(f"SSRF 防护：禁止访问内网地址 {address}")


def _guess_json_response(response: httpx.Response) -> Any | None:
    content_type = response.headers.get("Content-Type", "").lower()
    if "json" in content_type:
        return response.json()
    try:
        return response.json()
    except Exception:
        return None


def _split_request_parts(
    input_params: list[dict[str, Any]] | None,
    args: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any], dict[str, str], dict[str, Any] | None]:
    path_args: dict[str, Any] = {}
    query_args: dict[str, Any] = {}
    header_args: dict[str, str] = {}
    body_args: dict[str, Any] = {}

    for item in input_params or []:
        name = str(item["name"])
        if name not in args:
            if item.get("required"):
                raise ValueError(f"缺少必填参数: {name}")
            continue

        value = args[name]
        location = item["location"]
        if location == "path":
            path_args[name] = value
        elif location == "query":
            query_args[name] = value
        elif location == "header":
            header_args[name] = str(value)
        elif location == "body":
            body_args[name] = value
        else:
            raise ValueError(f"不支持的参数位置: {location}")

    return path_args, query_args, header_args, body_args or None


async def test_api_tool(tool: APITool, args: dict[str, Any]) -> dict[str, Any]:
    request_url: str | None = None
    request_headers: dict[str, str] | None = None
    request_query_params: dict[str, Any] | None = None
    request_body: dict[str, Any] | list[Any] | str | None = None
    started = time.perf_counter()

    try:
        path_args, query_args, header_args, body_args = _split_request_parts(
            tool.input_params or [],
            args,
        )
        request_url = _render_url_template(tool.url, path_args)
        validate_external_url(request_url)
        auth_headers, auth_query_params = _resolve_auth_parts(tool.auth_type, tool.auth_config)
        request_headers = {**header_args, **auth_headers}
        request_query_params = {**query_args, **auth_query_params}
        request_body = body_args if tool.method in {"POST", "PUT"} else None

        async with httpx.AsyncClient(timeout=tool.timeout_seconds, follow_redirects=False) as client:
            response = await client.request(
                tool.method,
                request_url,
                headers=request_headers,
                params=request_query_params,
                json=request_body,
            )

        latency_ms = int((time.perf_counter() - started) * 1000)
        response_raw = response.text
        json_payload = _guess_json_response(response)
        response_extracted = json_payload if json_payload is not None else response_raw

        return {
            "success": response.is_success,
            "status_code": response.status_code,
            "latency_ms": latency_ms,
            "request_url": request_url,
            "request_headers": request_headers,
            "request_query_params": request_query_params,
            "request_body": request_body,
            "response_raw": response_raw,
            "response_extracted": response_extracted,
            "error_message": None,
        }
    except Exception as exc:
        return {
            "success": False,
            "status_code": None,
            "latency_ms": int((time.perf_counter() - started) * 1000),
            "request_url": request_url,
            "request_headers": request_headers,
            "request_query_params": request_query_params,
            "request_body": request_body,
            "response_raw": None,
            "response_extracted": None,
            "error_message": str(exc),
        }


def _param_type_to_python(param_type: str) -> type[Any]:
    if param_type == "number":
        return float
    if param_type == "integer":
        return int
    if param_type == "boolean":
        return bool
    if param_type == "array":
        return list[Any]
    if param_type == "object":
        return dict[str, Any]
    return str


def _normalize_model_name(name: str) -> str:
    normalized = re.sub(r"[^a-zA-Z0-9_]+", "_", name).strip("_")
    return normalized or "APITool"


def build_args_schema(name: str, input_params: list[dict[str, Any]] | None) -> type[BaseModel]:
    fields: dict[str, tuple[type[Any], Field]] = {}
    for item in input_params or []:
        field_name = str(item["name"])
        field_type = _param_type_to_python(str(item.get("type") or "string"))
        default = ... if item.get("required") else None
        description = item.get("description")
        fields[field_name] = (
            field_type,
            Field(default=default, description=description),
        )
    return create_model(f"{_normalize_model_name(name)}Args", **fields)


class DynamicAPITool(BaseTool):
    model_config = ConfigDict(arbitrary_types_allowed=True)

    name: str
    description: str
    args_schema: type[BaseModel]
    api_tool: Any

    def _run(self, *args: Any, **kwargs: Any) -> Any:
        raise NotImplementedError("DynamicAPITool 仅支持异步调用")

    async def _arun(self, *args: Any, **kwargs: Any) -> Any:
        kwargs.pop("run_manager", None)
        result = await test_api_tool(self.api_tool, kwargs)
        if not result["success"]:
            raise ValueError(result["error_message"] or "API 工具调用失败")
        return result["response_extracted"]


def build_dynamic_api_tool(tool: APITool) -> DynamicAPITool:
    args_schema = build_args_schema(tool.name, tool.input_params or [])
    dynamic_tool = DynamicAPITool(
        name=tool.name,
        description=tool.description,
        args_schema=args_schema,
        api_tool=tool,
    )
    object.__setattr__(dynamic_tool, "is_data_source", tool.is_data_source)
    object.__setattr__(dynamic_tool, "data_type", tool.data_type or "json")
    object.__setattr__(dynamic_tool, "data_title", tool.name)
    return dynamic_tool
