from __future__ import annotations

import logging
import os
from enum import StrEnum
from typing import TYPE_CHECKING, Any, TypedDict

from langchain_core.language_models import BaseChatModel

from neo_stock_team.schemas.common import ModelConfig

if TYPE_CHECKING:
    from neo_stock_team.config import ProviderSettings, ReasoningConfig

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


def _get_provider_settings(provider: LLMProvider) -> ProviderSettings | None:
    """从全局 Settings 获取该 provider 的连接参数。"""
    try:
        from neo_stock_team.config import get_settings
        settings = get_settings()
        return getattr(settings.models, provider.value.replace("-", "_"), None)
    except Exception:
        return None


def _resolve_api_key(model_config: ModelConfig, provider_config: ProviderConfig) -> str | None:
    """API key 优先级：model_config.api_key_env → 环境变量 → config.yaml provider 配置。"""
    env_name = model_config.api_key_env or provider_config.get("default_api_key_env")
    if env_name:
        val = os.environ.get(env_name)
        if val:
            return val
    return None


def _resolve_reasoning(
    model_config: ModelConfig,
    provider_settings: ProviderSettings | None,
) -> ReasoningConfig | None:
    """推理配置优先级：model_config.reasoning > provider_settings.reasoning。"""
    if model_config.reasoning is not None:
        return model_config.reasoning  # type: ignore[return-value]
    if provider_settings is not None and provider_settings.reasoning is not None:
        return provider_settings.reasoning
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
    provider_settings = _get_provider_settings(provider)

    # API key：env var 优先，若未设置则回落到 config.yaml provider 配置
    api_key = _resolve_api_key(model_config, provider_config)
    if not api_key and provider_settings and provider_settings.api_key:
        api_key = provider_settings.api_key

    # 推理配置：model_config 优先，回落到 provider_settings
    reasoning = _resolve_reasoning(model_config, provider_settings)

    common_kwargs: dict = {
        "model": model_config.model,
        "temperature": model_config.temperature,
        "max_tokens": model_config.max_tokens,
    }

    if provider in (LLMProvider.OPENAI, LLMProvider.DEEPSEEK, LLMProvider.DASHSCOPE, LLMProvider.OPENAI_COMPATIBLE):
        return _create_openai_compatible(provider, provider_config, model_config, api_key, provider_settings, common_kwargs, reasoning)

    if provider == LLMProvider.ANTHROPIC:
        return _create_anthropic(api_key, model_config, common_kwargs, reasoning)

    if provider == LLMProvider.GEMINI:
        return _create_gemini(api_key, model_config, common_kwargs, reasoning)

    if provider == LLMProvider.LITELLM:
        return _create_litellm(api_key, common_kwargs, reasoning)

    msg = f"Provider {provider} 已注册但未实现创建逻辑"
    raise NotImplementedError(msg)


def _create_openai_compatible(
    provider: LLMProvider,
    provider_config: ProviderConfig,
    model_config: ModelConfig,
    api_key: str | None,
    provider_settings: ProviderSettings | None,
    common_kwargs: dict,
    reasoning: ReasoningConfig | None = None,
) -> BaseChatModel:
    from langchain_openai import ChatOpenAI

    # base_url 优先级：model_config 覆盖 > config.yaml provider 配置 > PROVIDER_REGISTRY 默认
    base_url = (
        model_config.base_url
        or (provider_settings.base_url if provider_settings and provider_settings.base_url else None)
        or provider_config.get("default_base_url")
    )

    if provider == LLMProvider.OPENAI_COMPATIBLE and not base_url:
        msg = "openai_compatible provider 必须提供 base_url"
        raise ValueError(msg)

    kwargs: dict[str, Any] = {**common_kwargs}
    if api_key:
        kwargs["api_key"] = api_key
    if base_url:
        kwargs["base_url"] = base_url

    # extra_body：model_config 覆盖合并到 provider_settings 基础之上
    merged_extra_body: dict[str, Any] = {}
    if provider_settings and provider_settings.extra_body:
        merged_extra_body.update(provider_settings.extra_body)
    if model_config.extra_body:
        merged_extra_body.update(model_config.extra_body)

    # OpenAI o 系列推理：reasoning_effort 通过 model_kwargs 传递
    model_extra: dict[str, Any] = {}
    if reasoning and reasoning.enabled and provider == LLMProvider.OPENAI:
        model_extra["reasoning_effort"] = reasoning.effort

    if merged_extra_body:
        model_extra["extra_body"] = merged_extra_body

    if model_extra:
        kwargs["model_kwargs"] = model_extra

    return ChatOpenAI(**kwargs)


def _create_anthropic(
    api_key: str | None,
    model_config: ModelConfig,
    common_kwargs: dict,
    reasoning: ReasoningConfig | None = None,
) -> BaseChatModel:
    from langchain_anthropic import ChatAnthropic

    kwargs: dict[str, Any] = {**common_kwargs}
    if api_key:
        kwargs["api_key"] = api_key

    if reasoning and reasoning.enabled:
        model_name: str = model_config.model
        # Opus 4.5+ 支持 effort 参数（native API feature）
        # 以 "opus-4" 为标记区分（claude-opus-4-5, claude-opus-4-6 等）
        if "opus-4" in model_name:
            kwargs["effort"] = reasoning.effort
        else:
            # Sonnet 3.7 / Claude 4 系列使用 thinking + budget_tokens
            # max_tokens 必须大于 budget_tokens，否则 API 报错
            budget = reasoning.budget_tokens
            if kwargs.get("max_tokens", 0) <= budget:
                kwargs["max_tokens"] = budget + 1024
            kwargs["thinking"] = {"type": "enabled", "budget_tokens": budget}

    return ChatAnthropic(**kwargs)


def _create_gemini(
    api_key: str | None,
    model_config: ModelConfig,
    common_kwargs: dict,
    reasoning: ReasoningConfig | None = None,
) -> BaseChatModel:
    from langchain_google_genai import ChatGoogleGenerativeAI

    kwargs: dict[str, Any] = {**common_kwargs}
    if api_key:
        kwargs["google_api_key"] = api_key

    if reasoning and reasoning.enabled:
        model_name: str = model_config.model
        # Gemini 2.5 系列使用 thinking_budget（整数 token 预算）
        # Gemini 3+ 系列使用 thinking_level（字符串强度等级）
        if "2.5" in model_name:
            kwargs["thinking_budget"] = reasoning.budget_tokens
        else:
            # Gemini 3+ thinking_level: "minimal"|"low"|"medium"|"high"
            # effort 值 "medium" 直接对应，其余亦兼容
            kwargs["thinking_level"] = reasoning.effort

    return ChatGoogleGenerativeAI(**kwargs)


def _create_litellm(
    api_key: str | None,
    common_kwargs: dict,
    reasoning: ReasoningConfig | None = None,
) -> BaseChatModel:
    try:
        from langchain_litellm import ChatLiteLLM
    except ImportError:
        msg = "langchain-litellm 包未安装，无法使用 litellm provider。请运行: uv add langchain-litellm"
        raise ImportError(msg)

    kwargs: dict[str, Any] = {**common_kwargs}
    if api_key:
        kwargs["api_key"] = api_key

    if reasoning and reasoning.enabled:
        model_name: str = common_kwargs.get("model", "")
        # LiteLLM 模型名通常带供应商前缀，如 anthropic/claude-sonnet-4-6
        # 根据前缀映射到对应推理参数
        provider_prefix = model_name.split("/")[0] if "/" in model_name else ""
        if provider_prefix == "anthropic" or "claude" in model_name:
            if "opus-4" in model_name:
                kwargs["effort"] = reasoning.effort
            else:
                budget = reasoning.budget_tokens
                if kwargs.get("max_tokens", 0) <= budget:
                    kwargs["max_tokens"] = budget + 1024
                kwargs["thinking"] = {"type": "enabled", "budget_tokens": budget}
        elif "gemini" in model_name:
            if "2.5" in model_name:
                kwargs["thinking_budget"] = reasoning.budget_tokens
            else:
                kwargs["thinking_level"] = reasoning.effort
        elif provider_prefix in ("openai", "") or "gpt" in model_name or model_name.startswith("o"):
            # OpenAI o 系列通过 model_kwargs 传递
            kwargs.setdefault("model_kwargs", {})["reasoning_effort"] = reasoning.effort

    return ChatLiteLLM(**kwargs)
