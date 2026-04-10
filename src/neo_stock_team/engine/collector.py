from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from langchain_core.messages import HumanMessage, SystemMessage

from neo_stock_team.engine.agent import run_agent
from neo_stock_team.engine.llm import resolve_model_config
from neo_stock_team.engine.types import DepartmentResultPackage
from neo_stock_team.schemas.workflow import StepConfig
from neo_stock_team.tools.registry import resolve_tool_sources

if TYPE_CHECKING:
    from langchain_mcp_adapters.client import MultiServerMCPClient
    from sqlalchemy.ext.asyncio import AsyncSession

    from neo_stock_team.engine.events import EventEmitter

COLLECTOR_STEP_ID = "__collector__"
COLLECTOR_DEPARTMENT_ID = "__collector__"

COLLECTOR_SYSTEM_PROMPT = """你是 Workflow 的前置数据采集器。
你的职责是先阅读后续节点画像，判断它们需要哪些基础数据，然后优先调用工具完成采集。
你要输出两部分内容：
1. 简要说明本次采集覆盖了哪些数据、服务哪些后续节点、是否存在缺口
2. 尽量把工具返回的结构化数据保留为附件，避免重复主观分析
不要直接代替后续节点完成深度分析，也不要重复抓取明显冗余的数据。"""


@dataclass
class CollectorConfig:
    id: str
    name: str
    description: str | None = None
    guidance_prompt: str | None = None
    llm_config_id: str | None = None
    tool_sources: list[dict[str, Any]] | None = None
    exclusive_tool_sources: list[dict[str, Any]] | None = None


def collector_config_from_model(collector: Any) -> CollectorConfig:
    return CollectorConfig(
        id=collector.id,
        name=collector.name,
        description=collector.description,
        guidance_prompt=collector.guidance_prompt,
        llm_config_id=collector.llm_config_id,
        tool_sources=collector.tool_sources_json,
        exclusive_tool_sources=collector.exclusive_tool_sources_json,
    )


def inject_collector_step(step_configs: list[StepConfig], collector_id: str | None) -> list[StepConfig]:
    if not collector_id:
        return step_configs

    injected_steps = [
        StepConfig(id=COLLECTOR_STEP_ID, collector=collector_id, depends_on=[]),
    ]
    for step in step_configs:
        if step.id == COLLECTOR_STEP_ID:
            continue
        deps = list(step.depends_on)
        if COLLECTOR_STEP_ID not in deps:
            deps.append(COLLECTOR_STEP_ID)
        injected_steps.append(step.model_copy(update={"depends_on": deps}))
    return injected_steps


def _summarize_tool_sources(tool_sources: list[dict[str, Any]] | None) -> str:
    if not tool_sources:
        return "未声明工具"

    parts: list[str] = []
    for source in tool_sources:
        source_type = source.get("type")
        if source_type == "local":
            parts.append(f"local:{source.get('name')}")
        elif source_type == "api":
            parts.append(f"api:{source.get('api_tool_id')}")
        elif source_type == "mcp":
            server = source.get("mcp_server_id") or source.get("uri") or "mcp"
            allowed = source.get("tools")
            parts.append(f"mcp:{server}" if not allowed else f"mcp:{server}[{', '.join(allowed)}]")
        else:
            parts.append(str(source))
    return "、".join(parts)


def build_workflow_profile_summary(
    step_configs: list[StepConfig],
    agent_lookup: dict[str, Any],
    department_lookup: dict[str, Any],
) -> str:
    if not step_configs:
        return "当前 Workflow 没有后续节点。"

    parts: list[str] = []
    for step in step_configs:
        if step.collector:
            continue
        if step.agent:
            agent = agent_lookup.get(step.agent)
            role_description = getattr(agent, "role_description", None) or "未提供角色说明"
            tool_sources = getattr(agent, "tool_sources_json", None)
            parts.append(
                f"- step={step.id} | type=agent | role={role_description} | tools={_summarize_tool_sources(tool_sources)}"
            )
            continue
        if step.department:
            department = department_lookup.get(step.department)
            if department is None:
                parts.append(f"- step={step.id} | type=department | department={step.department} | 配置缺失")
                continue
            objective = getattr(department, "objective", None) or "未提供目标"
            work_mode = getattr(department, "work_mode", None) or "sequential"
            parts.append(
                f"- step={step.id} | type=department | objective={objective} | work_mode={work_mode}"
            )
    return "\n".join(parts)


def build_collector_messages(
    *,
    collector: CollectorConfig,
    workflow_steps: list[StepConfig],
    agent_lookup: dict[str, Any],
    department_lookup: dict[str, Any],
    user_input: str | None,
    workflow_started_at: str | None = None,
) -> list[SystemMessage | HumanMessage]:
    system_parts = [COLLECTOR_SYSTEM_PROMPT]
    if workflow_started_at:
        system_parts.append(f"\n当前时间：{workflow_started_at}")
    system_parts.append(f"\nCollector 名称：{collector.name}")
    if collector.description:
        system_parts.append(f"\nCollector 说明：{collector.description}")
    system_parts.append("\n下游节点画像摘要：")
    system_parts.append(build_workflow_profile_summary(workflow_steps, agent_lookup, department_lookup))
    if collector.guidance_prompt:
        system_parts.append(f"\n用户补充要求：\n{collector.guidance_prompt}")

    return [
        SystemMessage(content="\n".join(system_parts)),
        HumanMessage(content=user_input or "请先为该 Workflow 完成前置数据采集。"),
    ]


async def run_collector(
    *,
    collector: CollectorConfig,
    workflow_steps: list[StepConfig],
    agent_lookup: dict[str, Any],
    department_lookup: dict[str, Any],
    step_id: str,
    user_input: str | None,
    session: AsyncSession | None,
    event_emitter: EventEmitter | None,
    mcp_client: MultiServerMCPClient | None,
    workflow_started_at: str | None = None,
) -> DepartmentResultPackage:
    model = await resolve_model_config(collector.llm_config_id, session)
    tools = await resolve_tool_sources(
        collector.tool_sources or [],
        session=session,
        mcp_client=mcp_client,
    )
    messages = build_collector_messages(
        collector=collector,
        workflow_steps=workflow_steps,
        agent_lookup=agent_lookup,
        department_lookup=department_lookup,
        user_input=user_input,
        workflow_started_at=workflow_started_at,
    )
    result = await run_agent(
        model=model,
        tools=tools,
        messages=messages,
        event_emitter=event_emitter,
    )
    return DepartmentResultPackage(
        department_id=COLLECTOR_DEPARTMENT_ID,
        step_id=step_id,
        final_result=result.output,
        data_attachments=result.data_attachments,
        completed_at=datetime.now(UTC).isoformat(),
    )
