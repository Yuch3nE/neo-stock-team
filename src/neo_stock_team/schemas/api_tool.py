from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from neo_stock_team.schemas.base import TimezoneResponseModel

APIToolMethod = Literal["GET", "POST", "PUT", "DELETE"]
APIToolAuthType = Literal["none", "bearer", "api_key", "basic"]
APIToolDataType = Literal["table", "text", "list", "json"]


class APIToolBase(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    description: str = Field(min_length=1)
    method: APIToolMethod
    url: str = Field(min_length=1)
    headers: dict[str, str] | None = None
    query_params: dict[str, Any] | None = None
    body_template: str | None = None
    params_schema: dict[str, Any]
    response_extract: str | None = None
    auth_type: APIToolAuthType = "none"
    auth_config: dict[str, Any] | None = None
    timeout_seconds: int = Field(default=30, ge=1, le=120)
    is_data_source: bool = False
    data_type: APIToolDataType | None = None
    is_active: bool = True

    @model_validator(mode="after")
    def validate_body_and_data_type(self) -> APIToolBase:
        if self.method in {"GET", "DELETE"} and self.body_template:
            raise ValueError("GET/DELETE 方法不能携带 body_template")
        if self.auth_type != "none" and not self.auth_config:
            raise ValueError("启用认证时必须提供 auth_config")
        if self.is_data_source and self.data_type is None:
            raise ValueError("is_data_source=true 时必须提供 data_type")
        if not self.is_data_source and self.data_type is not None:
            raise ValueError("is_data_source=false 时不能提供 data_type")
        schema_type = self.params_schema.get("type")
        if schema_type is not None and schema_type != "object":
            raise ValueError("params_schema 顶层 type 必须是 object")
        return self


class APIToolCreate(APIToolBase):
    pass


class APIToolUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    description: str | None = Field(default=None, min_length=1)
    method: APIToolMethod | None = None
    url: str | None = Field(default=None, min_length=1)
    headers: dict[str, str] | None = None
    query_params: dict[str, Any] | None = None
    body_template: str | None = None
    params_schema: dict[str, Any] | None = None
    response_extract: str | None = None
    auth_type: APIToolAuthType | None = None
    auth_config: dict[str, Any] | None = None
    timeout_seconds: int | None = Field(default=None, ge=1, le=120)
    is_data_source: bool | None = None
    data_type: APIToolDataType | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def validate_partial_payload(self) -> APIToolUpdate:
        if self.method in {"GET", "DELETE"} and self.body_template:
            raise ValueError("GET/DELETE 方法不能携带 body_template")
        if self.auth_type == "none" and self.auth_config is not None:
            raise ValueError("auth_type=none 时不应提供 auth_config")
        if self.params_schema is not None:
            schema_type = self.params_schema.get("type")
            if schema_type is not None and schema_type != "object":
                raise ValueError("params_schema 顶层 type 必须是 object")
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
    headers: dict[str, str] | None = None
    query_params: dict[str, Any] | None = None
    body_template: str | None = None
    params_schema: dict[str, Any]
    response_extract: str | None = None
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
