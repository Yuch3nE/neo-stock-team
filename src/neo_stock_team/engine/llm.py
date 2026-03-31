"""M2.1 — LLM 工厂：根据 model_config 创建 ChatModel 实例。"""

from langchain_core.language_models.chat_models import BaseChatModel

from neo_stock_team.config import settings


def parse_model_string(model_string: str) -> tuple[str, str]:
    """解析 'provider/model' 格式字符串，返回 (provider, model_name)。"""
    if "/" not in model_string:
        raise ValueError(f"模型字符串格式错误，期望 'provider/model'，实际: {model_string}")
    provider, model_name = model_string.split("/", 1)
    return provider.lower(), model_name


def create_llm(model_config: dict | None = None) -> BaseChatModel:
    """根据 model_config 创建 ChatModel 实例。

    model_config 示例::

        {
            "model": "openai/gpt-4o",
            "temperature": 0.3,
            "max_tokens": 4096,
        }

    无 model_config 时使用 settings.default_model。
    """
    config = model_config or {}
    model_string = config.get("model", settings.default_model)
    provider, model_name = parse_model_string(model_string)

    # 提取通用参数
    kwargs: dict = {}
    if "temperature" in config:
        kwargs["temperature"] = config["temperature"]
    if "max_tokens" in config:
        kwargs["max_tokens"] = config["max_tokens"]

    if provider == "openai":
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=model_name,
            api_key=settings.openai_api_key,
            base_url=settings.openai_base_url,
            **kwargs,
        )

    if provider == "anthropic":
        from langchain_anthropic import ChatAnthropic

        return ChatAnthropic(
            model=model_name,
            api_key=settings.anthropic_api_key,
            **kwargs,
        )

    if provider == "deepseek":
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=model_name,
            api_key=settings.deepseek_api_key,
            base_url="https://api.deepseek.com/v1",
            **kwargs,
        )

    raise ValueError(f"不支持的 LLM 提供商: {provider}")
