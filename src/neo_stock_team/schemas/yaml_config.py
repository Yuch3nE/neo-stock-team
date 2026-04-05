from __future__ import annotations

from pydantic import BaseModel, Field

from neo_stock_team.schemas.api_tool import (
    APIToolExample,
    APIToolInputParam,
    APIToolOutputParam,
)
from neo_stock_team.schemas.common import ModelConfig, ToolSource
from neo_stock_team.schemas.workflow import StepConfig


class YAMLMCPServerConfig(BaseModel):
    id: str
    name: str
    description: str | None = None
    transport_type: str
    uri: str | None = None
    command: str | None = None
    args: list[str] | None = None
    headers: dict[str, str] | None = None
    env: dict[str, str] | None = None
    is_active: bool = True


class YAMLAPIToolConfig(BaseModel):
    id: str
    name: str
    description: str
    method: str
    url: str
    request_content_type: str = "application/json"
    input_params: list[APIToolInputParam] = Field(default_factory=list)
    output_params: list[APIToolOutputParam] = Field(default_factory=list)
    examples: list[APIToolExample] = Field(default_factory=list)
    auth_type: str = "none"
    auth_config: dict[str, object] | None = None
    timeout_seconds: int = 30
    is_data_source: bool = False
    data_type: str | None = None
    is_active: bool = True


class YAMLAgentConfig(BaseModel):
    id: str
    name: str
    role_description: str | None = None
    system_prompt: str = ""
    guidance_prompt: str | None = None
    model: ModelConfig | None = None
    tool_sources: list[ToolSource] | None = None


class YAMLDepartmentConfig(BaseModel):
    id: str
    name: str
    work_mode: str = "sequential"
    members: list[str] = Field(default_factory=list)
    manager: str | None = None
    judge: str | None = None
    debate_rounds: int | None = None
    objective: str | None = None


class YAMLCollectorConfig(BaseModel):
    id: str
    name: str
    description: str | None = None
    guidance_prompt: str | None = None
    model: ModelConfig | None = None
    tool_sources: list[ToolSource] | None = None
    exclusive_tool_sources: list[ToolSource] | None = None


class YAMLWorkflowConfig(BaseModel):
    name: str
    description: str | None = None
    collector_id: str | None = None
    steps: list[StepConfig] = Field(default_factory=list)


class YAMLConfig(BaseModel):
    version: str = "1"
    mcp_servers: list[YAMLMCPServerConfig] | None = None
    api_tools: list[YAMLAPIToolConfig] | None = None
    agents: list[YAMLAgentConfig] | None = None
    departments: list[YAMLDepartmentConfig] | None = None
    collectors: list[YAMLCollectorConfig] | None = None
    workflow: YAMLWorkflowConfig | None = None
