from __future__ import annotations

import base64
import ipaddress
import json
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
_QUOTED_PLACEHOLDER_PATTERN = re.compile(r'"\{([a-zA-Z_][a-zA-Z0-9_]*)\}"')


def _resolve_required_arg(args: dict[str, Any], key: str) -> Any:
    if key not in args:
        raise ValueError(f"缺少模板参数: {key}")
    return args[key]


def _render_url_template(template: str, args: dict[str, Any]) -> str:
    def _replace(match: re.Match[str]) -> str:
        value = _resolve_required_arg(args, match.group(1))
        return quote(str(value), safe="")

    return _PLACEHOLDER_PATTERN.sub(_replace, template)


def _render_text_template(template: str, args: dict[str, Any]) -> str:
    def _replace(match: re.Match[str]) -> str:
        value = _resolve_required_arg(args, match.group(1))
        return str(value)

    return _PLACEHOLDER_PATTERN.sub(_replace, template)


def _render_json_template(template: str, args: dict[str, Any]) -> dict[str, Any] | list[Any] | str:
    def _replace_quoted(match: re.Match[str]) -> str:
        value = _resolve_required_arg(args, match.group(1))
        return json.dumps(value, ensure_ascii=False)

    rendered = _QUOTED_PLACEHOLDER_PATTERN.sub(_replace_quoted, template)

    def _replace(match: re.Match[str]) -> str:
        value = _resolve_required_arg(args, match.group(1))
        return json.dumps(value, ensure_ascii=False)

    rendered = _PLACEHOLDER_PATTERN.sub(_replace, rendered)
    return json.loads(rendered)


def _render_query_params(query_params: dict[str, Any] | None, args: dict[str, Any]) -> dict[str, Any]:
    rendered = {
        key: _render_text_template(value, args) if isinstance(value, str) else value
        for key, value in (query_params or {}).items()
    }
    rendered.update(args)
    return rendered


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


def _parse_jsonpath(expression: str) -> list[str | int]:
    if not expression.startswith("$"):
        raise ValueError("response_extract 仅支持以 $ 开头的 JSONPath")

    tokens: list[str | int] = []
    index = 1
    while index < len(expression):
        if expression[index] == ".":
            index += 1
            start = index
            while index < len(expression) and expression[index] not in ".[":
                index += 1
            name = expression[start:index]
            if not name:
                raise ValueError("无效的 JSONPath")
            tokens.append(name)
            continue
        if expression[index] == "[":
            index += 1
            start = index
            while index < len(expression) and expression[index] != "]":
                index += 1
            if index >= len(expression):
                raise ValueError("无效的 JSONPath")
            raw = expression[start:index]
            if raw == "*":
                tokens.append(raw)
            elif raw.isdigit():
                tokens.append(int(raw))
            else:
                raise ValueError("JSONPath 仅支持数组下标")
            index += 1
            continue
        raise ValueError("JSONPath 语法不受支持")
    return tokens


def extract_json_response(payload: Any, expression: str | None) -> Any:
    if not expression:
        return payload

    current = payload
    for token in _parse_jsonpath(expression):
        if token == "*":
            if not isinstance(current, list):
                raise ValueError("JSONPath 通配符只能用于数组")
            return current
        if isinstance(token, int):
            if not isinstance(current, list) or token >= len(current):
                raise ValueError("JSONPath 数组下标越界")
            current = current[token]
            continue
        if not isinstance(current, dict) or token not in current:
            raise ValueError(f"JSONPath 字段不存在: {token}")
        current = current[token]
    return current


def _guess_json_response(response: httpx.Response) -> Any | None:
    content_type = response.headers.get("Content-Type", "").lower()
    if "json" in content_type:
        return response.json()
    try:
        return response.json()
    except Exception:
        return None


async def test_api_tool(tool: APITool, args: dict[str, Any]) -> dict[str, Any]:
    request_url: str | None = None
    request_headers: dict[str, str] | None = None
    request_query_params: dict[str, Any] | None = None
    request_body: dict[str, Any] | list[Any] | str | None = None
    started = time.perf_counter()

    try:
        request_url = _render_url_template(tool.url, args)
        validate_external_url(request_url)
        auth_headers, auth_query_params = _resolve_auth_parts(tool.auth_type, tool.auth_config)
        request_headers = {**(tool.headers or {}), **auth_headers}
        request_query_params = _render_query_params(tool.query_params, args)
        request_query_params.update(auth_query_params)
        if tool.body_template:
            request_body = _render_json_template(tool.body_template, args)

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

        if tool.response_extract:
            if json_payload is None:
                raise ValueError("response_extract 仅支持 JSON 响应")
            response_extracted = extract_json_response(json_payload, tool.response_extract)
        elif json_payload is not None:
            response_extracted = json_payload
        else:
            response_extracted = response_raw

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


def _json_schema_to_python_type(schema: dict[str, Any]) -> type[Any]:
    schema_type = schema.get("type")
    if schema_type == "number":
        return float
    if schema_type == "integer":
        return int
    if schema_type == "boolean":
        return bool
    if schema_type == "array":
        return list[Any]
    if schema_type == "object":
        return dict[str, Any]
    return str


def build_args_schema(name: str, params_schema: dict[str, Any]) -> type[BaseModel]:
    properties = params_schema.get("properties") or {}
    required = set(params_schema.get("required") or [])
    fields: dict[str, tuple[type[Any], Field]] = {}
    for key, schema in properties.items():
        property_schema = schema if isinstance(schema, dict) else {}
        field_type = _json_schema_to_python_type(property_schema)
        default = ... if key in required else None
        description = property_schema.get("description")
        fields[key] = (field_type, Field(default=default, description=description))
    if not fields:
        fields["payload"] = (dict[str, Any], Field(default_factory=dict, description="请求参数"))
    return create_model(f"{name.title()}Args", **fields)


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
    args_schema = build_args_schema(tool.name, tool.params_schema or {"type": "object"})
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
