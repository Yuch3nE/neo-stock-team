from __future__ import annotations

import re
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from neo_stock_team.schemas.base import TimezoneResponseModel

APIToolMethod = Literal["GET", "POST", "PUT", "DELETE"]
APIToolAuthType = Literal["none", "bearer", "api_key", "basic"]
APIToolDataType = Literal["table", "text", "list", "json"]
APIToolValueType = Literal["string", "number", "integer", "boolean", "object", "array"]
APIToolParamLocation = Literal["path", "query", "body", "header"]
APIToolFillMode = Literal["llm"]
APIToolRequestContentType = Literal["application/json"]

_PARAM_NAME_PATTERN = r"^[a-zA-Z_][a-zA-Z0-9_]*$"
_URL_PLACEHOLDER_PATTERN = re.compile(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}")


class APIToolInputParam(BaseModel):
    name: str = Field(min_length=1, max_length=64, pattern=_PARAM_NAME_PATTERN)
    description: str | None = None
    type: APIToolValueType
    location: APIToolParamLocation
    required: bool = False
    fill_mode: APIToolFillMode = "llm"


class APIToolOutputParam(BaseModel):
    name: str = Field(min_length=1, max_length=64, pattern=_PARAM_NAME_PATTERN)
    description: str | None = None
    type: APIToolValueType
    children: list[APIToolOutputParam] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_children(self) -> APIToolOutputParam:
        if self.children and self.type != "object":
            raise ValueError("只有 object 类型可以定义 children")
        return self


class APIToolExample(BaseModel):
    query: str = Field(min_length=1)
    input_param: str = Field(min_length=1, max_length=64, pattern=_PARAM_NAME_PATTERN)
    value: str = Field(min_length=1)


APIToolOutputParam.model_rebuild()


def _extract_placeholder_names(url: str) -> set[str]:
    return set(_URL_PLACEHOLDER_PATTERN.findall(url))


def _validate_shared_rules(
    *,
    method: APIToolMethod,
    url: str,
    request_content_type: APIToolRequestContentType,
    input_params: list[APIToolInputParam],
    examples: list[APIToolExample],
    auth_type: APIToolAuthType,
    auth_config: dict[str, Any] | None,
    is_data_source: bool,
    data_type: APIToolDataType | None,
) -> None:
    if request_content_type != "application/json":
        raise ValueError("当前仅支持 application/json")

    input_names: set[str] = set()
    path_param_names: set[str] = set()
    for item in input_params:
        if item.name in input_names:
            raise ValueError(f"输入参数名重复: {item.name}")
        input_names.add(item.name)
        if item.location == "path":
            path_param_names.add(item.name)

    if method in {"GET", "DELETE"} and any(item.location == "body" for item in input_params):
        raise ValueError("GET/DELETE 方法不能包含 body 参数")

    placeholder_names = _extract_placeholder_names(url)
    if path_param_names != placeholder_names:
        raise ValueError("path 参数必须与 URL 占位符完全一致")

    for item in examples:
        if item.input_param not in input_names:
            raise ValueError(f"示例引用了不存在的输入参数: {item.input_param}")

    if auth_type != "none" and not auth_config:
        raise ValueError("启用认证时必须提供 auth_config")
    if auth_type == "none" and auth_config is not None:
        raise ValueError("auth_type=none 时不应提供 auth_config")

    if is_data_source and data_type is None:
        raise ValueError("is_data_source=true 时必须提供 data_type")
    if not is_data_source and data_type is not None:
        raise ValueError("is_data_source=false 时不能提供 data_type")


class APIToolBase(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    description: str = Field(min_length=1)
    method: APIToolMethod
    url: str = Field(min_length=1)
    request_content_type: APIToolRequestContentType = "application/json"
    input_params: list[APIToolInputParam] = Field(default_factory=list)
    output_params: list[APIToolOutputParam] = Field(default_factory=list)
    examples: list[APIToolExample] = Field(default_factory=list)
    auth_type: APIToolAuthType = "none"
    auth_config: dict[str, Any] | None = None
    timeout_seconds: int = Field(default=30, ge=1, le=120)
    is_data_source: bool = False
    data_type: APIToolDataType | None = None
    is_active: bool = True

    @model_validator(mode="after")
    def validate_fields(self) -> APIToolBase:
        _validate_shared_rules(
            method=self.method,
            url=self.url,
            request_content_type=self.request_content_type,
            input_params=self.input_params,
            examples=self.examples,
            auth_type=self.auth_type,
            auth_config=self.auth_config,
            is_data_source=self.is_data_source,
            data_type=self.data_type,
        )
        return self


class APIToolCreate(APIToolBase):
    pass


class APIToolUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    description: str | None = Field(default=None, min_length=1)
    method: APIToolMethod | None = None
    url: str | None = Field(default=None, min_length=1)
    request_content_type: APIToolRequestContentType | None = None
    input_params: list[APIToolInputParam] | None = None
    output_params: list[APIToolOutputParam] | None = None
    examples: list[APIToolExample] | None = None
    auth_type: APIToolAuthType | None = None
    auth_config: dict[str, Any] | None = None
    timeout_seconds: int | None = Field(default=None, ge=1, le=120)
    is_data_source: bool | None = None
    data_type: APIToolDataType | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def validate_partial_payload(self) -> APIToolUpdate:
        if self.request_content_type not in {None, "application/json"}:
            raise ValueError("当前仅支持 application/json")
        if self.auth_type == "none" and self.auth_config is not None:
            raise ValueError("auth_type=none 时不应提供 auth_config")
        if self.is_data_source is False and self.data_type is not None:
            raise ValueError("is_data_source=false 时不能提供 data_type")
        if self.is_data_source is True and self.data_type is None:
            raise ValueError("is_data_source=true 时必须提供 data_type")
        return self


class APIToolResponse(TimezoneResponseModel):
    id: str
    name: str
    description: str
    method: APIToolMethod
    url: str
    request_content_type: APIToolRequestContentType
    input_params: list[APIToolInputParam]
    output_params: list[APIToolOutputParam]
    examples: list[APIToolExample]
    auth_type: APIToolAuthType
    auth_config: dict[str, Any] | None = None
    timeout_seconds: int
    is_data_source: bool
    data_type: APIToolDataType | None = None
    last_tested_at: datetime | None = None
    last_test_success: bool | None = None
    is_active: bool
    owner_id: str
    created_at: datetime
    updated_at: datetime


class APIToolTestRequest(BaseModel):
    args: dict[str, Any] = Field(default_factory=dict)


class APIToolDraftTestRequest(BaseModel):
    tool: APIToolCreate
    args: dict[str, Any] = Field(default_factory=dict)


class APIToolTestResult(BaseModel):
    success: bool
    status_code: int | None = None
    latency_ms: int | None = None
    request_url: str | None = None
    request_headers: dict[str, str] | None = None
    request_query_params: dict[str, Any] | None = None
    request_body: dict[str, Any] | list[Any] | str | None = None
    response_raw: str | None = None
    response_extracted: Any | None = None
    error_message: str | None = None
