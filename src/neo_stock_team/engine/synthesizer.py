"""Workflow 最终报告自动归纳模块。

在 DAG 所有终端节点完成后，利用 LLM 将各部门 final_result 合成为一份结构化最终报告。
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from langchain_core.messages import HumanMessage, SystemMessage

from neo_stock_team.engine.events import (
    AGENT_STREAMING_DELTA,
    DEPARTMENT_COMPLETED,
    DEPARTMENT_START,
    DepartmentEventEmitter,
)
from neo_stock_team.engine.graph import extract_workflow_output
from neo_stock_team.engine.llm import resolve_model_config
from neo_stock_team.engine.state import WorkflowState

if TYPE_CHECKING:
    from neo_stock_team.engine.events import EventEmitter
    from neo_stock_team.engine.types import DepartmentResultPackage
    from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

SYNTHESIZER_DEPARTMENT_ID = "__synthesizer__"

SYNTHESIZER_SYSTEM_PROMPT = """\
你是 Workflow 最终报告的归纳专家。你将收到来自多个分析部门的独立研究结论及其数据附件。
你的职责是将所有部门的分析成果归纳整合为一份高质量、结构化的综合报告。

要求：
1. 使用 Markdown 格式输出
2. 提炼各部门的关键结论，消除重复内容
3. 按主题（而非按部门）组织报告结构
4. 适当引用数据附件中的关键数据（表格、指标等）来支撑结论
5. 如部门间存在分歧或矛盾，应明确指出并给出综合判断
6. 报告末尾附上"综合结论与建议"小节
7. 保持专业、客观的语气
"""


def _build_synthesis_prompt(
    results: list[DepartmentResultPackage],
    step_runtime: dict[str, Any] | None = None,
    custom_system_prompt: str | None = None,
) -> list[SystemMessage | HumanMessage]:
    """构造归纳 LLM 的消息列表。"""
    parts: list[str] = []
    for pkg in results:
        dept_id = pkg["department_id"]
        step_id = pkg["step_id"]
        label = f"部门 {dept_id}（step: {step_id}）"
        section = f"### {label}\n\n{pkg['final_result']}"

        # 附加数据附件内容
        attachments = pkg.get("data_attachments")
        if attachments:
            att_lines: list[str] = []
            for att in attachments:
                att_lines.append(f"**{att['title']}**（{att['type']}）\n\n{att['content']}")
            section += "\n\n#### 数据附件\n\n" + "\n\n".join(att_lines)

        parts.append(section)

    user_content = (
        "以下是各分析部门提交的独立结论，请归纳整合为一份结构化最终报告：\n\n"
        + "\n\n---\n\n".join(parts)
    )

    return [
        SystemMessage(content=custom_system_prompt if custom_system_prompt else SYNTHESIZER_SYSTEM_PROMPT),
        HumanMessage(content=user_content),
    ]


async def synthesize_workflow_report(
    final_state: WorkflowState,
    *,
    session: AsyncSession,
    event_emitter: EventEmitter | None = None,
    workflow_run_id: str,
    custom_system_prompt: str | None = None,
) -> str | None:
    """从 DAG 终端节点结果中归纳生成最终报告。

    Returns:
        归纳后的报告文本，若无终端结果则返回 None。
    """
    terminal_results = extract_workflow_output(final_state)
    if not terminal_results:
        logger.info("synthesize_workflow_report: no terminal results, skipping")
        return None

    # 单终端节点且无 collector —— 直接使用其 final_result，无需额外 LLM 调用
    if len(terminal_results) == 1:
        logger.info("synthesize_workflow_report: single terminal result, using directly")
        return terminal_results[0]["final_result"]

    logger.info(
        "synthesize_workflow_report: synthesizing %d terminal results", len(terminal_results)
    )

    # 构建消息
    messages = _build_synthesis_prompt(
        terminal_results,
        step_runtime=final_state.get("step_runtime"),
        custom_system_prompt=custom_system_prompt,
    )

    # 获取 LLM（使用系统默认模型）
    llm = await resolve_model_config(None, session)

    # 用 DepartmentEventEmitter 包装，使 streaming delta 带上 department_id
    synth_emitter: DepartmentEventEmitter | None = None
    if event_emitter:
        synth_emitter = DepartmentEventEmitter(
            event_emitter,
            department_id=SYNTHESIZER_DEPARTMENT_ID,
            department_name="报告归纳",
            step_id="__synthesizer__",
        )
        # 发射 department.start 让前端发现此面板
        synth_emitter.emit(DEPARTMENT_START, {})

    # 流式调用 LLM
    chunks: list[str] = []
    async for chunk in llm.astream(messages):
        token = chunk.content if hasattr(chunk, "content") else str(chunk)
        if isinstance(token, str) and token:
            chunks.append(token)
            if synth_emitter:
                synth_emitter.emit(
                    AGENT_STREAMING_DELTA,
                    {"delta": token, "agent_name": "报告归纳"},
                )

    report = "".join(chunks)

    # 发射 department.completed
    if synth_emitter:
        synth_emitter.emit(
            DEPARTMENT_COMPLETED,
            {"final_result_preview": report[:200], "final_result": report},
        )

    logger.info("synthesize_workflow_report: generated %d chars", len(report))
    return report
