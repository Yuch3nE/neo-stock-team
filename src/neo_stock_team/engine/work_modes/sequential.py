from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from neo_stock_team.engine.agent import run_agent
from neo_stock_team.engine.events import DEPARTMENT_MEMBER_COMPLETED, DEPARTMENT_MEMBER_START
from neo_stock_team.engine.llm import resolve_model_config
from neo_stock_team.engine.prompts import build_member_context_messages, build_member_system_message
from neo_stock_team.engine.types import AgentResult
from neo_stock_team.engine.work_modes.base import (
    AgentConfig,
    CollaborationResult,
    DepartmentConfig,
    MemberOutput,
    WorkMode,
)
from neo_stock_team.tools.registry import resolve_tool_sources

if TYPE_CHECKING:
    from langchain_mcp_adapters.client import MultiServerMCPClient
    from sqlalchemy.ext.asyncio import AsyncSession

    from neo_stock_team.engine.events import DepartmentEventEmitter, EventEmitter

logger = logging.getLogger(__name__)


class SequentialMode(WorkMode):
    """sequential 工作模式：按顺序执行成员 Agent，后者可看到前者的输出。

    按 design.md §4.1：
    - 第 1 个成员：注入 upstream_results + objective
    - 第 2+ 个成员：注入 objective + 前序所有成员输出（累积注入）
    """

    def validate_config(self, department: DepartmentConfig) -> None:
        if not department.member_agent_ids:
            msg = f"sequential 模式至少需要 1 个成员 Agent，Department {department.id!r} 成员为空"
            raise ValueError(msg)

    async def run_collaboration(
        self,
        *,
        department: DepartmentConfig,
        agent_configs: dict[str, AgentConfig],
        upstream_results: dict[str, Any] | None,
        excluded_tool_sources: list[dict[str, Any]] | None = None,
        session: AsyncSession | None = None,
        user_input: str | None = None,
        event_emitter: EventEmitter | DepartmentEventEmitter | None = None,
        mcp_client: MultiServerMCPClient | None = None,
        workflow_started_at: str | None = None,
    ) -> CollaborationResult:
        member_outputs: list[MemberOutput] = []
        all_data_attachments = []

        for i, agent_id in enumerate(department.member_agent_ids):
            agent = agent_configs.get(agent_id)
            if agent is None:
                msg = f"成员 Agent {agent_id!r} 未找到"
                raise ValueError(msg)

            is_first = i == 0

            if event_emitter:
                event_emitter.emit(
                    DEPARTMENT_MEMBER_START,
                    {"agent_id": agent_id, "agent_name": agent.name, "index": i},
                )

            # 构建 LLM
            model = await resolve_model_config(agent.llm_config_id, session)

            # 解析工具
            tools = await resolve_tool_sources(
                agent.tool_sources or [],
                session=session,
                mcp_client=mcp_client,
                excluded_tool_sources=excluded_tool_sources,
            )

            # 构建消息
            system_msg = build_member_system_message(agent, department.objective, current_datetime=workflow_started_at)
            context_msgs = build_member_context_messages(
                upstream_results=upstream_results,
                previous_outputs=member_outputs,
                is_first_member=is_first,
                user_input=user_input,
            )
            messages = [system_msg, *context_msgs]

            # 执行 Agent（§17.3：捕获失败，不中断循环，交给 manager 决定）
            try:
                result = await run_agent(
                    model=model,
                    tools=tools,
                    messages=messages,
                    event_emitter=event_emitter,
                )
            except Exception as exc:
                logger.warning("sequential: 成员 %s (%s) 执行失败: %s", agent.name, agent_id, exc)
                result = AgentResult(
                    output=f"[成员 {agent.name} 执行失败: {exc}]",
                    is_failed=True,
                    error_message=str(exc),
                )

            member_output = MemberOutput(
                agent_id=agent_id,
                agent_name=agent.name,
                result=result,
            )
            member_outputs.append(member_output)

            # 收集 data_attachments
            if result.data_attachments:
                all_data_attachments.extend(result.data_attachments)

            if event_emitter:
                event_emitter.emit(
                    DEPARTMENT_MEMBER_COMPLETED,
                    {
                        "agent_id": agent_id,
                        "agent_name": agent.name,
                        "output_preview": result.output[:200],
                    },
                )

            logger.info("sequential: 成员 %s (%s) 完成", agent.name, agent_id)

        return CollaborationResult(
            member_outputs=member_outputs,
            data_attachments=all_data_attachments,
        )
