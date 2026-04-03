from datetime import datetime
from typing import Literal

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


class GuidanceCopilotMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class GuidanceCopilotAgentContext(BaseModel):
    name: str = ""
    role_description: str | None = None
    system_prompt: str = ""
    guidance_prompt: str | None = None


class GuidanceCopilotRequest(BaseModel):
    copilot_llm_config_id: str = Field(min_length=1)
    agent_context: GuidanceCopilotAgentContext
    messages: list[GuidanceCopilotMessage] = Field(default_factory=list)
    mode: Literal["chat", "refine", "summarize_to_draft"] = "chat"


class GuidanceCopilotDraft(BaseModel):
    candidate_guidance_prompt: str
    suggested_followups: list[str] = Field(default_factory=list)


class GuidanceCopilotResponse(BaseModel):
    assistant_message: str
    candidate_guidance_prompt: str
    suggested_followups: list[str] = Field(default_factory=list)
