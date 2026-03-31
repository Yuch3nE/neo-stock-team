from functools import lru_cache

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}

    # 数据库
    DATABASE_URL: str = "sqlite+aiosqlite:///./dev.db"

    # 认证
    SECRET_KEY: str  # 必须通过环境变量设置，无默认值；未设置时应用无法启动
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    COOKIE_SECURE: bool = True  # 生产环境必须为 True；开发环境 HTTP 时设为 False

    # LLM API Keys
    OPENAI_API_KEY: str | None = None
    OPENAI_BASE_URL: str | None = None
    ANTHROPIC_API_KEY: str | None = None
    DASHSCOPE_API_KEY: str | None = None
    DEEPSEEK_API_KEY: str | None = None
    GOOGLE_API_KEY: str | None = None

    # 默认模型
    DEFAULT_MODEL: str = "openai/gpt-4o"

    # 应用
    DEBUG: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
