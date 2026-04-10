from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from neo_stock_team.engine.agent import run_agent
from neo_stock_team.engine.events import (
    DEBATE_JUDGE_EVALUATION,
    DEBATE_JUDGE_VERDICT,
    DEBATE_ROUND_START,
    DEPARTMENT_MEMBER_COMPLETED,
    DEPARTMENT_MEMBER_START,
)
from neo_stock_team.engine.llm import resolve_model_config
from neo_stock_team.engine.prompts import (
    build_bear_opening_messages,
    build_bull_opening_messages,
    build_debate_system_message,
    build_judge_evaluation_messages,
    build_judge_verdict_messages,
    build_rebuttal_messages,
)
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
    from langchain_core.language_models import BaseChatModel
    from langchain_core.tools import BaseTool
    from langchain_mcp_adapters.client import MultiServerMCPClient
    from sqlalchemy.ext.asyncio import AsyncSession

    from neo_stock_team.engine.events import DepartmentEventEmitter, EventEmitter

logger = logging.getLogger(__name__)

TERMINATE_MARKER = "[TERMINATE]"
DEFAULT_DEBATE_ROUNDS = 3


class DebateMode(WorkMode):
    """debate 工作模式：正方/反方交替辩论，judge 每轮评判，最终裁决。

    按 design.md §4.4：
    - members[0] = 正方(bull)，members[1] = 反方(bear)
    - 每轮：bull 发言 → bear 发言 → judge 评判（可 [TERMINATE]）
    - 最终：judge 裁决
    - 返回 CollaborationResult 含 extra_context（辩论摘要 + 裁决），交给 manager 收口
    """

    def validate_config(self, department: DepartmentConfig) -> None:
        if len(department.member_agent_ids) < 2:  # noqa: PLR2004
            msg = (
                f"debate 模式至少需要 2 个成员 Agent（正方/反方），"
                f"Department {department.id!r} 只有 {len(department.member_agent_ids)} 个"
            )
            raise ValueError(msg)

        if not department.judge_agent_id:
            msg = f"debate 模式必须指定 judge_agent_id，Department {department.id!r} 未配置"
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
        total_rounds = department.debate_rounds or DEFAULT_DEBATE_ROUNDS

        bull_id = department.member_agent_ids[0]
        bear_id = department.member_agent_ids[1]
        judge_id = department.judge_agent_id
        assert judge_id is not None  # validated in validate_config  # noqa: S101

        bull_agent = agent_configs[bull_id]
        bear_agent = agent_configs[bear_id]
        judge_agent = agent_configs[judge_id]

        # 初始化 model + tools（多轮复用）
        bull_model, bull_tools = await self._init_agent_resources(
            bull_agent,
            mcp_client,
            session,
            excluded_tool_sources=excluded_tool_sources,
        )
        bear_model, bear_tools = await self._init_agent_resources(
            bear_agent,
            mcp_client,
            session,
            excluded_tool_sources=excluded_tool_sources,
        )
        judge_model, judge_tools = await self._init_agent_resources(
            judge_agent,
            mcp_client,
            session,
            excluded_tool_sources=excluded_tool_sources,
        )

        # 构建 system messages
        bull_sys = build_debate_system_message(bull_agent, "正方（看多）", department.objective, current_datetime=workflow_started_at)
        bear_sys = build_debate_system_message(bear_agent, "反方（看空）", department.objective, current_datetime=workflow_started_at)
        judge_sys = build_debate_system_message(judge_agent, "裁判", department.objective, current_datetime=workflow_started_at)

        all_data_attachments = []
        debate_transcript_parts: list[str] = []

        # 跟踪最新论点
        latest_bull_arg = ""
        latest_bear_arg = ""
        latest_judge_eval = ""
        judge_verdict_result: AgentResult | None = None

        for round_num in range(1, total_rounds + 1):
            if event_emitter:
                event_emitter.emit(
                    DEBATE_ROUND_START,
                    {"round": round_num, "total_rounds": total_rounds, "department_id": department.id},
                )

            # --- Bull 发言 ---
            if event_emitter:
                event_emitter.emit(
                    DEPARTMENT_MEMBER_START,
                    {"agent_id": bull_id, "agent_name": bull_agent.name, "index": 0},
                )

            if round_num == 1:
                bull_context = build_bull_opening_messages(upstream_results, user_input=user_input)
            else:
                bull_context = build_rebuttal_messages(
                    opponent_argument=latest_bear_arg,
                    judge_evaluation=latest_judge_eval,
                    role_label="正方（看多）",
                    round_num=round_num,
                )

            try:
                bull_result = await run_agent(
                    model=bull_model,
                    tools=bull_tools,
                    messages=[bull_sys, *bull_context],
                    event_emitter=event_emitter,
                )
            except Exception as exc:
                logger.warning("debate: 正方 %s 执行失败: %s", bull_agent.name, exc)
                bull_result = AgentResult(
                    output=f"[正方 {bull_agent.name} 执行失败: {exc}]",
                    is_failed=True,
                    error_message=str(exc),
                )
            latest_bull_arg = bull_result.output
            if bull_result.data_attachments:
                all_data_attachments.extend(bull_result.data_attachments)

            debate_transcript_parts.append(
                f"## 第 {round_num} 轮 - 正方 ({bull_agent.name})\n\n{latest_bull_arg}"
            )

            if event_emitter:
                event_emitter.emit(
                    DEPARTMENT_MEMBER_COMPLETED,
                    {"agent_id": bull_id, "agent_name": bull_agent.name, "output_preview": latest_bull_arg[:200], "output": latest_bull_arg},
                )

            # --- Bear 发言 ---
            if event_emitter:
                event_emitter.emit(
                    DEPARTMENT_MEMBER_START,
                    {"agent_id": bear_id, "agent_name": bear_agent.name, "index": 1},
                )

            if round_num == 1:
                bear_context = build_bear_opening_messages(latest_bull_arg)
            else:
                bear_context = build_rebuttal_messages(
                    opponent_argument=latest_bull_arg,
                    judge_evaluation=latest_judge_eval,
                    role_label="反方（看空）",
                    round_num=round_num,
                )

            try:
                bear_result = await run_agent(
                    model=bear_model,
                    tools=bear_tools,
                    messages=[bear_sys, *bear_context],
                    event_emitter=event_emitter,
                )
            except Exception as exc:
                logger.warning("debate: 反方 %s 执行失败: %s", bear_agent.name, exc)
                bear_result = AgentResult(
                    output=f"[反方 {bear_agent.name} 执行失败: {exc}]",
                    is_failed=True,
                    error_message=str(exc),
                )
            latest_bear_arg = bear_result.output
            if bear_result.data_attachments:
                all_data_attachments.extend(bear_result.data_attachments)

            debate_transcript_parts.append(
                f"## 第 {round_num} 轮 - 反方 ({bear_agent.name})\n\n{latest_bear_arg}"
            )

            if event_emitter:
                event_emitter.emit(
                    DEPARTMENT_MEMBER_COMPLETED,
                    {"agent_id": bear_id, "agent_name": bear_agent.name, "output_preview": latest_bear_arg[:200], "output": latest_bear_arg},
                )

            # --- Judge 轮间评判 ---
            judge_eval_context = build_judge_evaluation_messages(
                bull_argument=latest_bull_arg,
                bear_argument=latest_bear_arg,
                round_num=round_num,
                total_rounds=total_rounds,
            )

            try:
                judge_eval_result = await run_agent(
                    model=judge_model,
                    tools=judge_tools,
                    messages=[judge_sys, *judge_eval_context],
                    event_emitter=event_emitter,
                )
                latest_judge_eval = judge_eval_result.output
                if judge_eval_result.data_attachments:
                    all_data_attachments.extend(judge_eval_result.data_attachments)
            except Exception as exc:
                logger.warning("debate: judge 轮间评判失败（第 %d 轮）: %s", round_num, exc)
                latest_judge_eval = f"[裁判评判失败: {exc}]"  # 保留错误记录，辩论继续

            debate_transcript_parts.append(
                f"## 第 {round_num} 轮 - 裁判评判\n\n{latest_judge_eval}"
            )

            if event_emitter:
                event_emitter.emit(
                    DEBATE_JUDGE_EVALUATION,
                    {
                        "round": round_num,
                        "judge_id": judge_id,
                        "evaluation_preview": latest_judge_eval[:200],
                        "evaluation": latest_judge_eval,
                    },
                )

            logger.info("debate round %d/%d 完成", round_num, total_rounds)

            # 提前终止检查
            if TERMINATE_MARKER in latest_judge_eval:
                logger.info("debate: judge 在第 %d 轮触发提前终止", round_num)
                break

        # --- Judge 最终裁决 ---
        full_transcript = "\n\n".join(debate_transcript_parts)
        verdict_context = build_judge_verdict_messages(full_transcript)

        try:
            judge_verdict_result = await run_agent(
                model=judge_model,
                tools=judge_tools,
                messages=[judge_sys, *verdict_context],
                event_emitter=event_emitter,
            )
            if judge_verdict_result.data_attachments:
                all_data_attachments.extend(judge_verdict_result.data_attachments)
        except Exception as exc:
            logger.warning("debate: judge 最终裁决失败: %s", exc)
            judge_verdict_result = AgentResult(
                output=f"[裁判 {judge_agent.name} 最终裁决失败: {exc}]",
                is_failed=True,
                error_message=str(exc),
            )

        if event_emitter:
            event_emitter.emit(
                DEBATE_JUDGE_VERDICT,
                {
                    "judge_id": judge_id,
                    "verdict_preview": judge_verdict_result.output[:200],
                    "verdict": judge_verdict_result.output,
                },
            )

        logger.info("debate: judge 最终裁决完成")

        # 组装 extra_context（辩论摘要 + 裁决，传递给 manager）
        extra_context = (
            f"# 辩论记录\n\n{full_transcript}\n\n"
            f"# 裁判最终裁决\n\n{judge_verdict_result.output}"
        )

        # 组装 member_outputs：bull 最终输出 + bear 最终输出 + judge 裁决
        member_outputs = [
            MemberOutput(agent_id=bull_id, agent_name=bull_agent.name, result=bull_result),
            MemberOutput(agent_id=bear_id, agent_name=bear_agent.name, result=bear_result),
            MemberOutput(agent_id=judge_id, agent_name=judge_agent.name, result=judge_verdict_result),
        ]

        return CollaborationResult(
            member_outputs=member_outputs,
            data_attachments=all_data_attachments,
            extra_context=extra_context,
        )

    @staticmethod
    async def _init_agent_resources(
        agent: AgentConfig,
        mcp_client: MultiServerMCPClient | None,
        session: AsyncSession | None,
        *,
        excluded_tool_sources: list[dict[str, Any]] | None = None,
    ) -> tuple[BaseChatModel, list[BaseTool]]:
        """初始化 Agent 的 LLM model 和 tools，供多轮复用。"""
        model = await resolve_model_config(agent.llm_config_id, session)
        tools = await resolve_tool_sources(
            agent.tool_sources or [],
            session=session,
            mcp_client=mcp_client,
            excluded_tool_sources=excluded_tool_sources,
        )
        return model, tools
