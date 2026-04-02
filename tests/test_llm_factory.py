"""LLM Provider 工厂测试。"""

from __future__ import annotations

from unittest.mock import patch

import pytest

from neo_stock_team.engine.llm import (
    PROVIDER_REGISTRY,
    LLMProvider,
    create_chat_model,
)
from neo_stock_team.schemas.common import ModelConfig


def test_provider_registry_covers_all_providers():
    """注册表覆盖全部 7 种 provider。"""
    for provider in LLMProvider:
        assert provider in PROVIDER_REGISTRY, f"Provider {provider} 未在注册表中"


def test_provider_registry_has_required_fields():
    """每个 provider 配置至少有 package 和 chat_class。"""
    for provider, config in PROVIDER_REGISTRY.items():
        assert "package" in config, f"Provider {provider} 缺少 package"
        assert "chat_class" in config, f"Provider {provider} 缺少 chat_class"


def test_create_chat_model_unknown_provider():
    """未知 provider 抛出 ValueError。"""
    config = ModelConfig(provider="unknown_provider", model="test")
    with pytest.raises(ValueError, match="不支持的 LLM provider"):
        create_chat_model(config)


@patch("neo_stock_team.engine.llm._get_provider_settings", return_value=None)
def test_create_chat_model_openai_compatible_requires_base_url(_mock_settings):
    """openai_compatible 没有 base_url 时抛出 ValueError。"""
    config = ModelConfig(provider="openai_compatible", model="test-model")
    with pytest.raises(ValueError, match="必须提供 base_url"):
        create_chat_model(config)


@patch.dict("os.environ", {"OPENAI_API_KEY": "sk-test-key"})
def test_create_chat_model_openai():
    """创建 OpenAI ChatModel 成功。"""
    config = ModelConfig(provider="openai", model="gpt-4o")
    model = create_chat_model(config)
    assert model is not None
    assert model.model_name == "gpt-4o"


@patch.dict("os.environ", {"DEEPSEEK_API_KEY": "ds-test-key"})
def test_create_chat_model_deepseek():
    """创建 DeepSeek ChatModel（OpenAI 兼容）成功。"""
    config = ModelConfig(provider="deepseek", model="deepseek-chat")
    model = create_chat_model(config)
    assert model is not None
    # DeepSeek 使用 ChatOpenAI + base_url
    assert "deepseek" in str(model.openai_api_base)


@patch.dict("os.environ", {"DASHSCOPE_API_KEY": "ds-test-key"})
def test_create_chat_model_dashscope():
    """创建 DashScope ChatModel（OpenAI 兼容）成功。"""
    config = ModelConfig(provider="dashscope", model="qwen-max")
    model = create_chat_model(config)
    assert model is not None
    assert "dashscope" in str(model.openai_api_base)


@patch.dict("os.environ", {"FAKE_KEY_ENV": "fake-key"})
def test_create_chat_model_openai_compatible_with_base_url():
    """openai_compatible 有 base_url 时创建成功。"""
    config = ModelConfig(
        provider="openai_compatible",
        model="llama3",
        base_url="http://localhost:11434/v1",
        api_key_env="FAKE_KEY_ENV",
    )
    model = create_chat_model(config)
    assert model is not None


@patch.dict("os.environ", {"ANTHROPIC_API_KEY": "ant-test-key"})
def test_create_chat_model_anthropic():
    """创建 Anthropic ChatModel 成功。"""
    config = ModelConfig(provider="anthropic", model="claude-4-sonnet")
    model = create_chat_model(config)
    assert model is not None


@patch.dict("os.environ", {"GOOGLE_API_KEY": "google-test-key"})
def test_create_chat_model_gemini():
    """创建 Gemini ChatModel 成功。"""
    config = ModelConfig(provider="gemini", model="gemini-2.0-flash")
    model = create_chat_model(config)
    assert model is not None
