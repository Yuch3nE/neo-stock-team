from __future__ import annotations

import json
import logging
import os
from collections.abc import AsyncIterator
from enum import StrEnum
from typing import TYPE_CHECKING, Any, TypedDict

from langchain_core.language_models import BaseChatModel

from neo_stock_team.schemas.common import ModelConfig

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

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
        return _create_openai_compatible(
            provider,
            provider_config,
            model_config,
            api_key,
            provider_settings,
            common_kwargs,
            reasoning,
        )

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

    model_extra: dict[str, Any] = {}
    if reasoning and reasoning.enabled:
        if provider == LLMProvider.OPENAI:
            # OpenAI o 系列推理：reasoning_effort 通过 model_kwargs 传递
            model_extra["reasoning_effort"] = reasoning.effort
        elif provider == LLMProvider.DEEPSEEK:
            # DeepSeek R1 / reasoner：通过 extra_body 的 thinking 字段启用
            thinking_cfg: dict[str, Any] = {"type": "enabled"}
            if reasoning.budget_tokens:
                thinking_cfg["budget_tokens"] = reasoning.budget_tokens
            merged_extra_body["thinking"] = thinking_cfg
        elif provider == LLMProvider.DASHSCOPE:
            # Dashscope Qwen3-thinking / QwQ：通过 extra_body 的 enable_thinking 字段
            merged_extra_body["enable_thinking"] = True
            if reasoning.budget_tokens:
                merged_extra_body["thinking_budget"] = reasoning.budget_tokens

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
        # LiteLLM 提供统一的 reasoning_effort 接口，内部自动翻译到各供应商原生格式
        # 参考：https://docs.litellm.ai/docs/reasoning_content
        kwargs.setdefault("model_kwargs", {})["reasoning_effort"] = reasoning.effort

    return ChatLiteLLM(**kwargs)


# ---------------------------------------------------------------------------
# LLMConfig（数据库存储）→ ChatModel 转换 & 连通性测试
# ---------------------------------------------------------------------------


def create_chat_model_from_llm_config(
    *,
    provider: str,
    model: str,
    base_url: str | None = None,
    api_key: str | None = None,
    api_key_env: str | None = None,
    temperature: float = 0.3,
    max_tokens: int = 4096,
    extra_params: dict | None = None,
    reasoning: dict | None = None,
) -> BaseChatModel:
    """从 LLMConfig 字段直接创建 ChatModel（不依赖 ModelConfig schema）。"""
    mc = ModelConfig(
        provider=provider,
        model=model,
        temperature=temperature,
        max_tokens=max_tokens,
        base_url=base_url,
        api_key_env=api_key_env,
        # extra_params 对应 extra_body，透传给 LLM 请求体
        extra_body=extra_params or {},
        reasoning=reasoning,
    )

    # 如果有明文 api_key，临时注入环境变量让 _resolve_api_key 取到
    env_injected: str | None = None
    if api_key:
        env_injected = f"_TEMP_LLM_KEY_{id(mc)}"
        os.environ[env_injected] = api_key
        mc.api_key_env = env_injected

    try:
        return create_chat_model(mc)
    finally:
        if env_injected:
            os.environ.pop(env_injected, None)


async def test_llm_connectivity(
    *,
    provider: str,
    model: str,
    base_url: str | None = None,
    api_key: str | None = None,
    api_key_env: str | None = None,
    temperature: float = 0.3,
    max_tokens: int = 4096,
    extra_params: dict | None = None,
    prompt: str = "hi",
) -> dict:
    """发送最小化请求验证 LLM 配置连通性。返回 dict 兼容 LLMTestResult schema。"""
    import time

    from langchain_core.messages import HumanMessage

    try:
        chat_model = create_chat_model_from_llm_config(
            provider=provider,
            model=model,
            base_url=base_url,
            api_key=api_key,
            api_key_env=api_key_env,
            temperature=temperature,
            max_tokens=max_tokens,
            extra_params=extra_params,
        )
        start = time.monotonic()
        response = await chat_model.ainvoke([HumanMessage(content=prompt)])
        elapsed = (time.monotonic() - start) * 1000
        content = response.content if isinstance(response.content, str) else str(response.content)
        return {
            "success": True,
            "latency_ms": round(elapsed, 1),
            "model_response": content[:200],
        }
    except Exception as e:
        return {
            "success": False,
            "error_type": type(e).__name__,
            "error_message": str(e)[:500],
        }


async def resolve_model_config(
    model_config_dict: dict[str, Any] | None,
    session: AsyncSession | None = None,
) -> BaseChatModel:
    """从 Agent 的 model_config_json 解析出 ChatModel。

    支持两种模式：
    - llm_config_id 存在时，从数据库查询 LLMConfig 创建
    - 否则：优先使用内联字段；若无内联配置，尝试查询用户全局默认模型；最后兜底 gpt-4o
    """
    resolved_config = model_config_dict or {}
    llm_config_id = resolved_config.get("llm_config_id")
    if llm_config_id:
        if session is None:
            msg = f"引用 LLM 配置 {llm_config_id!r} 时必须提供数据库 session"
            raise ValueError(msg)

        from neo_stock_team.config import get_settings
        from neo_stock_team.repositories.llm_config import get_llm_config
        from neo_stock_team.utils.crypto import decrypt_api_key

        config = await get_llm_config(session, llm_config_id)
        if config is None:
            msg = f"引用的 LLM 配置不存在: {llm_config_id}"
            raise ValueError(msg)
        if not config.is_active:
            msg = f"引用的 LLM 配置已禁用: {config.name}"
            raise ValueError(msg)

        api_key = None
        if config.api_key_encrypted:
            settings = get_settings()
            api_key = decrypt_api_key(config.api_key_encrypted, settings.auth.secret_key)

        return create_chat_model_from_llm_config(
            provider=config.provider,
            model=config.model,
            base_url=config.base_url,
            api_key=api_key,
            api_key_env=config.api_key_env,
            temperature=config.temperature,
            max_tokens=config.max_tokens,
            extra_params=config.extra_params,
            reasoning=config.reasoning,
        )

    # 无 llm_config_id：若也无内联 provider/model，尝试查询全局默认模型
    if not resolved_config.get("provider") and not resolved_config.get("model") and session is not None:
        from neo_stock_team.engine.context_vars import WORKFLOW_OWNER_ID
        from neo_stock_team.repositories.llm_config import get_default_llm_config
        from neo_stock_team.config import get_settings
        from neo_stock_team.utils.crypto import decrypt_api_key

        owner_id = WORKFLOW_OWNER_ID.get()
        if owner_id:
            default_config = await get_default_llm_config(session, owner_id)
            if default_config is not None:
                api_key = None
                if default_config.api_key_encrypted:
                    settings = get_settings()
                    api_key = decrypt_api_key(default_config.api_key_encrypted, settings.auth.secret_key)
                return create_chat_model_from_llm_config(
                    provider=default_config.provider,
                    model=default_config.model,
                    base_url=default_config.base_url,
                    api_key=api_key,
                    api_key_env=default_config.api_key_env,
                    temperature=default_config.temperature,
                    max_tokens=default_config.max_tokens,
                    extra_params=default_config.extra_params,
                    reasoning=default_config.reasoning,
                )

    # 内联模式（向后兼容）或最终兜底 gpt-4o
    fallback = resolved_config or {"provider": "openai", "model": "gpt-4o"}
    mc = ModelConfig(**{k: v for k, v in fallback.items() if k != "llm_config_id"})
    return create_chat_model(mc)


def _stringify_llm_content(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
            else:
                parts.append(str(item))
        return "".join(parts)
    return str(content)


def _build_guidance_copilot_reply_instruction(mode: str) -> str:
    mode_hints = {
        "chat": "结合用户当前诉求，继续追问或收敛出更清晰的 Agent 工作指导。",
        "refine": "基于已有草稿进一步打磨措辞、结构和执行约束。",
        "summarize_to_draft": "优先收敛出一版可直接写入 guidance_prompt 的成稿。",
    }
    current_mode_hint = mode_hints.get(mode, mode_hints["chat"])

    return (
        "你是 Neo Stock Team 的 Agent Guidance Copilot，负责帮助用户为 Agent 编写 guidance_prompt。\n"
        "你的目标是把用户的自然语言想法整理成可执行、可落地、可直接贴入 Agent 配置的工作指导。\n"
        "请始终使用简体中文回复。\n"
        "请区分 system_prompt 与 guidance_prompt：system_prompt 定义身份，"
        "guidance_prompt 定义具体工作要求、分析边界、输出要求、风险约束与协作要求。\n"
        "你当前的任务重点是："
        f"{current_mode_hint}\n"
        "请直接像一名专业 Copilot 一样，用自然语言回复用户。\n"
        "回复要具体、可执行，必要时可以补充追问，但不要把回答写成 JSON。\n"
        "不要输出 markdown 代码块。"
    )


def _build_guidance_copilot_draft_instruction(mode: str) -> str:
    mode_hints = {
        "chat": "结合用户当前诉求，总结出一版更清晰的 Agent 工作指导草稿。",
        "refine": "基于已有草稿进一步打磨措辞、结构和执行约束。",
        "summarize_to_draft": "优先输出一版可直接写入 guidance_prompt 的成稿。",
    }
    current_mode_hint = mode_hints.get(mode, mode_hints["chat"])

    return (
        "你是 Neo Stock Team 的 Agent Guidance Copilot，负责帮助用户为 Agent 编写 guidance_prompt。\n"
        "请始终使用简体中文回复。\n"
        "请区分 system_prompt 与 guidance_prompt：system_prompt 定义身份，"
        "guidance_prompt 定义具体工作要求、分析边界、输出要求、风险约束与协作要求。\n"
        "你当前的任务重点是："
        f"{current_mode_hint}\n"
        "返回内容必须是 JSON 对象，且只能包含以下字段："
        'candidate_guidance_prompt、suggested_followups。\n'
        "candidate_guidance_prompt 必须是一段可直接应用到 guidance_prompt 的正文，不要解释这是什么。\n"
        "suggested_followups 最多给 3 条简短追问，没有就返回空数组。\n"
        "不要输出 markdown 代码块，不要输出 JSON 以外的任何文字。"
    )


def _build_guidance_copilot_prompt_messages(
    *,
    agent_context: dict[str, Any],
    messages: list[dict[str, str]],
    system_instruction: str,
):
    from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

    agent_context_json = json.dumps(agent_context, ensure_ascii=False, indent=2)
    prompt_messages = [
        SystemMessage(content=system_instruction),
        HumanMessage(
            content=(
                "这是当前正在编辑的 Agent 草稿，请在整个对话中都以此为准：\n"
                f"{agent_context_json}"
            )
        ),
    ]

    for message in messages:
        if message["role"] == "assistant":
            prompt_messages.append(AIMessage(content=message["content"]))
        else:
            prompt_messages.append(HumanMessage(content=message["content"]))

    return prompt_messages


async def _generate_guidance_copilot_assistant_message(
    *,
    chat_model: BaseChatModel,
    agent_context: dict[str, Any],
    messages: list[dict[str, str]],
    mode: str,
) -> str:
    prompt_messages = _build_guidance_copilot_prompt_messages(
        agent_context=agent_context,
        messages=messages,
        system_instruction=_build_guidance_copilot_reply_instruction(mode),
    )
    response = await chat_model.ainvoke(prompt_messages)
    assistant_message = _stringify_llm_content(response.content).strip()
    if not assistant_message:
        msg = "Copilot 模型没有返回可展示的回复，请调整提示或更换模型后重试"
        raise ValueError(msg)
    return assistant_message


async def _generate_guidance_copilot_draft(
    *,
    chat_model: BaseChatModel,
    agent_context: dict[str, Any],
    messages: list[dict[str, str]],
    mode: str,
) -> dict[str, Any]:
    from neo_stock_team.schemas.agent import GuidanceCopilotDraft

    prompt_messages = _build_guidance_copilot_prompt_messages(
        agent_context=agent_context,
        messages=messages,
        system_instruction=_build_guidance_copilot_draft_instruction(mode),
    )
    response = await chat_model.ainvoke(prompt_messages)
    raw_content = _stringify_llm_content(response.content)

    try:
        parsed = GuidanceCopilotDraft.model_validate_json(raw_content)
    except Exception as exc:
        msg = "Copilot 模型返回了无法解析的结构化结果，请调整提示或更换模型后重试"
        raise ValueError(msg) from exc

    return parsed.model_dump()


async def stream_guidance_copilot_response_events(
    *,
    provider: str,
    model: str,
    base_url: str | None = None,
    api_key: str | None = None,
    api_key_env: str | None = None,
    temperature: float = 0.3,
    max_tokens: int = 4096,
    extra_params: dict | None = None,
    reasoning: dict | None = None,
    agent_context: dict[str, Any],
    messages: list[dict[str, str]],
    mode: str = "chat",
) -> AsyncIterator[dict[str, Any]]:
    chat_model = create_chat_model_from_llm_config(
        provider=provider,
        model=model,
        base_url=base_url,
        api_key=api_key,
        api_key_env=api_key_env,
        temperature=temperature,
        max_tokens=max_tokens,
        extra_params=extra_params,
        reasoning=reasoning,
    )
    prompt_messages = _build_guidance_copilot_prompt_messages(
        agent_context=agent_context,
        messages=messages,
        system_instruction=_build_guidance_copilot_reply_instruction(mode),
    )

    assistant_parts: list[str] = []
    async for chunk in chat_model.astream(prompt_messages):
        delta = _stringify_llm_content(getattr(chunk, "content", ""))
        if not delta.strip():
            continue
        assistant_parts.append(delta)
        yield {"event": "assistant.delta", "data": {"delta": delta}}

    assistant_message = "".join(assistant_parts).strip()
    if not assistant_message:
        msg = "Copilot 模型没有返回可展示的回复，请调整提示或更换模型后重试"
        raise ValueError(msg)

    yield {"event": "assistant.completed", "data": {"assistant_message": assistant_message}}
    draft = await _generate_guidance_copilot_draft(
        chat_model=chat_model,
        agent_context=agent_context,
        messages=[*messages, {"role": "assistant", "content": assistant_message}],
        mode=mode,
    )
    yield {"event": "draft.ready", "data": draft}
    yield {"event": "completed", "data": {"assistant_message": assistant_message, **draft}}
