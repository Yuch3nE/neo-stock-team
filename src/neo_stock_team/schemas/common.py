from __future__ import annotations

from typing import TYPE_CHECKING, Annotated, Any, Literal

from pydantic import BaseModel, Field, model_validator

if TYPE_CHECKING:
    pass


class ModelConfig(BaseModel):
    provider: str = Field(
        default="",
        description="openai | anthropic | deepseek | dashscope | gemini | litellm | openai_compatible"
    )
    model: str = Field(default="", description="模型名称，如 gpt-4o、claude-4-sonnet、qwen-max")
    temperature: float = 0.3
    max_tokens: int = 4096
    base_url: str | None = None
    api_key_env: str | None = None
    extra_body: dict[str, Any] = {}  # 透传给 LLM 请求体（如 reasoning_effort、thinking 等参数）
    reasoning: Any | None = None  # ReasoningConfig | None，避免循环导入
    llm_config_id: str | None = Field(default=None, description="引用已配置 LLM（优先于内联字段）")


class LocalToolSource(BaseModel):
    type: Literal["local"] = "local"
    name: str


class MCPServerSource(BaseModel):
    type: Literal["mcp"] = "mcp"
    mcp_server_id: str | None = None
    uri: str | None = None
    tools: list[str] | None = None

    @model_validator(mode="after")
    def validate_source(self) -> MCPServerSource:
        if bool(self.mcp_server_id) == bool(self.uri):
            msg = "mcp 工具源必须且只能提供 mcp_server_id 或 uri 其中之一"
            raise ValueError(msg)
        return self


class SkillPackSource(BaseModel):
    type: Literal["skill"] = "skill"
    skill_id: str


class APIToolSource(BaseModel):
    type: Literal["api"] = "api"
    api_tool_id: str


ToolSource = Annotated[
    LocalToolSource | MCPServerSource | APIToolSource | SkillPackSource,
    Field(discriminator="type"),
]
