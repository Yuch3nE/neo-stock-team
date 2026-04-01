from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, field_validator
from pydantic_settings import BaseSettings, PydanticBaseSettingsSource, YamlConfigSettingsSource

# 优先从项目根目录的 config.yaml 读取；若不存在则只依赖环境变量与默认值
_CONFIG_YAML = Path("config.yaml")


# ---------------------------------------------------------------------------
# 嵌套配置模型
# ---------------------------------------------------------------------------


class DatabaseConfig(BaseModel):
    """数据库连接配置。"""

    type: Literal["sqlite", "postgresql"] = "sqlite"

    # SQLite
    path: str = "./dev.db"

    # PostgreSQL
    host: str = "localhost"
    port: int = 5432
    user: str = ""
    password: str = ""
    name: str = "neo_stock"

    @property
    def url(self) -> str:
        if self.type == "sqlite":
            return f"sqlite+aiosqlite:///{self.path}"
        return f"postgresql+asyncpg://{self.user}:{self.password}@{self.host}:{self.port}/{self.name}"


class AuthConfig(BaseModel):
    """认证与 JWT 配置。"""

    secret_key: str = ""  # 必须填写，留空时 JWT 签名不安全
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7
    cookie_secure: bool = True  # 生产必须为 True；本地 HTTP 开发设为 False

    @field_validator("secret_key")
    @classmethod
    def warn_empty_secret_key(cls, v: str) -> str:
        if not v:
            import warnings
            warnings.warn(
                "auth.secret_key 未设置，JWT 签名将使用空字符串，"
                "请在 config.yaml 或环境变量 AUTH__SECRET_KEY 中配置",
                stacklevel=2,
            )
        return v


class ReasoningConfig(BaseModel):
    """推理/思维链模式配置。

    各供应商参数映射：
    - OpenAI o 系列:          reasoning_effort = effort（"low"|"medium"|"high"）
    - Anthropic Opus 4.5+:   effort = effort（"low"|"medium"|"high"|"max"）
    - Anthropic Sonnet/其他:  thinking.budget_tokens = budget_tokens
    - Gemini 3+:              thinking_level = effort（"minimal"|"low"|"medium"|"high"）
    - Gemini 2.5:             thinking_budget = budget_tokens
    - DeepSeek reasoner:      使用 deepseek-reasoner 模型，无需额外参数
    - Dashscope QwQ:          使用 qwq-32b 模型，无需额外参数
    """

    enabled: bool = True
    effort: str = "medium"  # OpenAI/Gemini 3+ 强度；Anthropic Opus 同义
    budget_tokens: int = 8000  # Anthropic Sonnet / Gemini 2.5 的 token 预算


class ProviderSettings(BaseModel):
    """单个大模型供应商的连接参数。"""

    api_key: str = ""
    base_url: str = ""  # 留空则使用各供应商默认地址
    extra_body: dict[str, Any] = {}  # 透传给 LLM 请求体（如 reasoning_effort 等参数）
    reasoning: ReasoningConfig | None = None  # 供应商级别推理模式默认配置


class ModelsConfig(BaseModel):
    """大模型供应商全局配置。"""

    default: str = "openai/gpt-4o"  # 格式：<provider>/<model-id>
    openai: ProviderSettings = ProviderSettings()
    anthropic: ProviderSettings = ProviderSettings()
    deepseek: ProviderSettings = ProviderSettings()
    dashscope: ProviderSettings = ProviderSettings()
    gemini: ProviderSettings = ProviderSettings()
    litellm: ProviderSettings = ProviderSettings()
    openai_compatible: ProviderSettings = ProviderSettings()


class AppConfig(BaseModel):
    """应用运行参数。"""

    debug: bool = False


# ---------------------------------------------------------------------------
# 顶层 Settings
# ---------------------------------------------------------------------------


class Settings(BaseSettings):
    model_config = {
        "case_sensitive": False,
        "env_nested_delimiter": "__",  # 允许 AUTH__SECRET_KEY=xxx 覆盖 auth.secret_key
    }

    database: DatabaseConfig = DatabaseConfig()
    auth: AuthConfig = AuthConfig()
    models: ModelsConfig = ModelsConfig()
    app: AppConfig = AppConfig()

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        # 优先级：初始化参数 > 环境变量 > config.yaml > 默认值
        sources: list[PydanticBaseSettingsSource] = [init_settings, env_settings]
        if _CONFIG_YAML.exists():
            sources.append(YamlConfigSettingsSource(settings_cls, yaml_file=_CONFIG_YAML))
        return tuple(sources)


@lru_cache
def get_settings() -> Settings:
    return Settings()

