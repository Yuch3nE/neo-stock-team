from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from neo_stock_team.schemas.base import TimezoneResponseModel


class LLMConfigCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    provider: str = Field(
        description="openai | anthropic | deepseek | dashscope | gemini | litellm | openai_compatible"
    )
    model: str = Field(min_length=1, max_length=128)
    base_url: str | None = None
    api_key: str | None = Field(default=None, description="明文 API Key，存储时加密")
    api_key_env: str | None = Field(default=None, description="环境变量名（api_key 为空时回退）")
    temperature: float = 0.3
    max_tokens: int = 4096
    extra_params: dict[str, Any] | None = None
    reasoning: dict[str, Any] | None = None
    is_active: bool = True


class LLMConfigUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    provider: str | None = None
    model: str | None = Field(default=None, min_length=1, max_length=128)
    base_url: str | None = None
    api_key: str | None = Field(default=None, description="新 API Key，传入则更新加密存储；不传则保留原值")
    api_key_env: str | None = None
    temperature: float | None = None
    max_tokens: int | None = None
    extra_params: dict[str, Any] | None = None
    reasoning: dict[str, Any] | None = None
    is_active: bool | None = None


class LLMConfigResponse(TimezoneResponseModel):
    id: str
    name: str
    provider: str
    model: str
    base_url: str | None = None
    api_key_masked: str | None = Field(default=None, description="脱敏后的 API Key（前4+后4位）")
    api_key_env: str | None = None
    temperature: float
    max_tokens: int
    extra_params: dict[str, Any] | None = None
    reasoning: dict[str, Any] | None = None
    is_active: bool
    is_default: bool
    owner_id: str
    created_at: datetime
    updated_at: datetime

class LLMTestRequest(BaseModel):
    prompt: str = "hi"


class LLMTestResult(BaseModel):
    success: bool
    latency_ms: float | None = None
    model_response: str | None = None
    error_type: str | None = None
    error_message: str | None = None
