from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # 数据库
    database_url: str = "sqlite+aiosqlite:///./dev.db"

    # LLM
    openai_api_key: str = ""
    openai_base_url: str | None = None
    anthropic_api_key: str = ""
    deepseek_api_key: str = ""
    default_model: str = "openai/gpt-4o"

    # 应用
    secret_key: str = "change-me-in-production"
    debug: bool = False

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()
