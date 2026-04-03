from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from neo_stock_team.schemas.base import TimezoneResponseModel

MCPTransportType = Literal["sse", "streamable_http", "stdio"]


class MCPDiscoveredTool(BaseModel):
    name: str
    description: str | None = None
    input_schema: dict[str, Any] | None = None


class MCPServerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    description: str | None = None
    transport_type: MCPTransportType
    uri: str | None = None
    command: str | None = None
    args: list[str] | None = None
    headers: dict[str, str] | None = None
    env: dict[str, str] | None = None
    is_active: bool = True

    @model_validator(mode="after")
    def validate_transport(self) -> "MCPServerCreate":
        if self.transport_type in {"sse", "streamable_http"} and not self.uri:
            raise ValueError("HTTP 类型 MCP 需要 uri")
        if self.transport_type == "stdio" and not self.command:
            raise ValueError("stdio 类型 MCP 需要 command")
        return self


class MCPServerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    description: str | None = None
    transport_type: MCPTransportType | None = None
    uri: str | None = None
    command: str | None = None
    args: list[str] | None = None
    headers: dict[str, str] | None = None
    env: dict[str, str] | None = None
    is_active: bool | None = None


class MCPServerResponse(TimezoneResponseModel):
    id: str
    name: str
    description: str | None = None
    transport_type: MCPTransportType
    uri: str | None = None
    command: str | None = None
    args: list[str] | None = None
    discovered_tools: list[MCPDiscoveredTool] | None = None
    last_tested_at: datetime | None = None
    last_test_success: bool | None = None
    has_headers: bool
    has_env: bool
    is_active: bool
    owner_id: str
    created_at: datetime
    updated_at: datetime


class MCPServerTestResult(BaseModel):
    success: bool
    tools: list[MCPDiscoveredTool] = Field(default_factory=list)
    error_message: str | None = None


class MCPToolInvokeRequest(BaseModel):
    args: dict[str, Any] = Field(default_factory=dict)


class MCPToolInvokeResult(BaseModel):
    success: bool
    duration_ms: int
    result: Any | None = None
    error_message: str | None = None
