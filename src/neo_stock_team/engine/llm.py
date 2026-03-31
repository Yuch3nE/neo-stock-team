from __future__ import annotations

import logging
import os
from enum import StrEnum
from typing import TypedDict

from langchain_core.language_models import BaseChatModel

from neo_stock_team.schemas.common import ModelConfig

logger = logging.getLogger(__name__)


class LLMProvider(StrEnum):
    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    DEEPSEEK = "deepseek"
    DASHSCOPE = "dashscope"
    GEMINI = "gemini"
    OPENAI_COMPATIBLE = "openai_compatible"
    LITELLM = "litellm"


class ProviderConfig(TypedDict, total=False):
    package: str
    chat_class: str
    default_base_url: str | None
    default_api_key_env: str
    supports_tool_calling: bool


PROVIDER_REGISTRY: dict[LLMProvider, ProviderConfig] = {
    LLMProvider.OPENAI: ProviderConfig(
        package="langchain-openai",
        chat_class="ChatOpenAI",
        default_api_key_env="OPENAI_API_KEY",
    ),
    LLMProvider.ANTHROPIC: ProviderConfig(
        package="langchain-anthropic",
        chat_class="ChatAnthropic",
        default_api_key_env="ANTHROPIC_API_KEY",
    ),
    LLMProvider.DEEPSEEK: ProviderConfig(
        package="langchain-openai",
        chat_class="ChatOpenAI",
        default_base_url="https://api.deepseek.com/v1",
        default_api_key_env="DEEPSEEK_API_KEY",
    ),
    LLMProvider.DASHSCOPE: ProviderConfig(
        package="langchain-openai",
        chat_class="ChatOpenAI",
        default_base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        default_api_key_env="DASHSCOPE_API_KEY",
    ),
    LLMProvider.GEMINI: ProviderConfig(
        package="langchain-google-genai",
        chat_class="ChatGoogleGenerativeAI",
        default_api_key_env="GOOGLE_API_KEY",
    ),
    LLMProvider.OPENAI_COMPATIBLE: ProviderConfig(
        package="langchain-openai",
        chat_class="ChatOpenAI",
    ),
    LLMProvider.LITELLM: ProviderConfig(
        package="langchain-litellm",
        chat_class="ChatLiteLLM",
        default_api_key_env="LITELLM_API_KEY",
    ),
}


def _resolve_api_key(model_config: ModelConfig, provider_config: ProviderConfig) -> str | None:
    """从环境变量解析 API key。优先使用 model_config 中指定的 env 名。"""
    env_name = model_config.api_key_env or provider_config.get("default_api_key_env")
    if env_name:
        return os.environ.get(env_name)
    return None


def create_chat_model(model_config: ModelConfig) -> BaseChatModel:
    """根据 ModelConfig 创建对应的 LangChain ChatModel 实例。

    支持 7 种 provider，按 tech-stack.md §4.1 设计。
    """
    provider_str = model_config.provider
    try:
        provider = LLMProvider(provider_str)
    except ValueError:
        msg = f"不支持的 LLM provider: {provider_str!r}，支持: {[p.value for p in LLMProvider]}"
        raise ValueError(msg)

    provider_config = PROVIDER_REGISTRY[provider]
    api_key = _resolve_api_key(model_config, provider_config)

    common_kwargs: dict = {
        "model": model_config.model,
        "temperature": model_config.temperature,
        "max_tokens": model_config.max_tokens,
    }

    if provider in (LLMProvider.OPENAI, LLMProvider.DEEPSEEK, LLMProvider.DASHSCOPE, LLMProvider.OPENAI_COMPATIBLE):
        return _create_openai_compatible(provider, provider_config, model_config, api_key, common_kwargs)

    if provider == LLMProvider.ANTHROPIC:
        return _create_anthropic(api_key, common_kwargs)

    if provider == LLMProvider.GEMINI:
        return _create_gemini(api_key, common_kwargs)

    if provider == LLMProvider.LITELLM:
        return _create_litellm(api_key, common_kwargs)

    msg = f"Provider {provider} 已注册但未实现创建逻辑"
    raise NotImplementedError(msg)


def _create_openai_compatible(
    provider: LLMProvider,
    provider_config: ProviderConfig,
    model_config: ModelConfig,
    api_key: str | None,
    common_kwargs: dict,
) -> BaseChatModel:
    from langchain_openai import ChatOpenAI

    base_url = model_config.base_url or provider_config.get("default_base_url")

    if provider == LLMProvider.OPENAI_COMPATIBLE and not base_url:
        msg = "openai_compatible provider 必须提供 base_url"
        raise ValueError(msg)

    kwargs = {**common_kwargs}
    if api_key:
        kwargs["api_key"] = api_key
    if base_url:
        kwargs["base_url"] = base_url

    return ChatOpenAI(**kwargs)


def _create_anthropic(api_key: str | None, common_kwargs: dict) -> BaseChatModel:
    from langchain_anthropic import ChatAnthropic

    kwargs = {**common_kwargs}
    if api_key:
        kwargs["api_key"] = api_key

    return ChatAnthropic(**kwargs)


def _create_gemini(api_key: str | None, common_kwargs: dict) -> BaseChatModel:
    from langchain_google_genai import ChatGoogleGenerativeAI

    kwargs = {**common_kwargs}
    if api_key:
        kwargs["google_api_key"] = api_key

    return ChatGoogleGenerativeAI(**kwargs)


def _create_litellm(api_key: str | None, common_kwargs: dict) -> BaseChatModel:
    try:
        from langchain_litellm import ChatLiteLLM
    except ImportError:
        msg = "langchain-litellm 包未安装，无法使用 litellm provider。请运行: uv add langchain-litellm"
        raise ImportError(msg)

    kwargs = {**common_kwargs}
    if api_key:
        kwargs["api_key"] = api_key

    return ChatLiteLLM(**kwargs)
