from datetime import datetime

from pydantic import BaseModel, Field

from neo_stock_team.schemas.base import TimezoneResponseModel
from neo_stock_team.schemas.common import ModelConfig, ToolSource


class AgentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    role_description: str | None = None
    system_prompt: str = ""
    guidance_prompt: str | None = None
    model_config_json: ModelConfig | None = None
    tool_sources_json: list[ToolSource] | None = None


class AgentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    role_description: str | None = None
    system_prompt: str | None = None
    guidance_prompt: str | None = None
    model_config_json: ModelConfig | None = None
    tool_sources_json: list[ToolSource] | None = None


class AgentResponse(TimezoneResponseModel):
    id: str
    name: str
    role_description: str | None = None
    system_prompt: str
    guidance_prompt: str | None = None
    model_config_json: ModelConfig | None = None
    tool_sources_json: list[ToolSource] | None = None
    owner_id: str
    created_at: datetime
    updated_at: datetime
