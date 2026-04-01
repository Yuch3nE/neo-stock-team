from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, PydanticBaseSettingsSource, YamlConfigSettingsSource

# 优先从项目根目录的 config.yaml 读取；若不存在则只依赖环境变量与默认值
_CONFIG_YAML = Path("config.yaml")


class Settings(BaseSettings):
    model_config = {"case_sensitive": False}

    # 数据库
    database_url: str = "sqlite+aiosqlite:///./dev.db"

    # 认证
    secret_key: str  # 必须设置，未设置时应用无法启动
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7
    cookie_secure: bool = True  # 生产环境必须为 True；本地 HTTP 开发设为 False

    # LLM API Keys
    openai_api_key: str | None = None
    openai_base_url: str | None = None
    anthropic_api_key: str | None = None
    dashscope_api_key: str | None = None
    deepseek_api_key: str | None = None
    google_api_key: str | None = None

    # 默认模型
    default_model: str = "openai/gpt-4o"

    # 应用
    debug: bool = False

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
        # 环境变量仍可用于 Docker/CI 场景覆盖 config.yaml 中的值
        sources: list[PydanticBaseSettingsSource] = [init_settings, env_settings]
        if _CONFIG_YAML.exists():
            sources.append(YamlConfigSettingsSource(settings_cls, yaml_file=_CONFIG_YAML))
        return tuple(sources)


@lru_cache
def get_settings() -> Settings:
    return Settings()
