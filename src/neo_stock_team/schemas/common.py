from __future__ import annotations

from typing import TYPE_CHECKING, Annotated, Any, Literal

from pydantic import BaseModel, Field

if TYPE_CHECKING:
    from neo_stock_team.config import ReasoningConfig


class ModelConfig(BaseModel):
    provider: str = Field(
        description="openai | anthropic | deepseek | dashscope | gemini | litellm | openai_compatible"
    )
    model: str = Field(description="模型名称，如 gpt-4o、claude-4-sonnet、qwen-max")
    temperature: float = 0.3
    max_tokens: int = 4096
    base_url: str | None = None
    api_key_env: str | None = None
    extra_body: dict[str, Any] = {}  # 透传给 LLM 请求体（如 reasoning_effort、thinking 等参数）
    reasoning: Any | None = None  # ReasoningConfig | None，避免循环导入


class LocalToolSource(BaseModel):
    type: Literal["local"] = "local"
    name: str


class MCPServerSource(BaseModel):
    type: Literal["mcp"] = "mcp"
    uri: str
    tools: list[str] | None = None


class SkillPackSource(BaseModel):
    type: Literal["skill"] = "skill"
    skill_id: str


ToolSource = Annotated[
    LocalToolSource | MCPServerSource | SkillPackSource,
    Field(discriminator="type"),
]
