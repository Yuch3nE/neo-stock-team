from __future__ import annotations

from typing import TYPE_CHECKING, Any

from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage

if TYPE_CHECKING:
    from neo_stock_team.engine.work_modes.base import AgentConfig, DepartmentConfig, MemberOutput


def build_member_system_message(agent: AgentConfig, objective: str | None) -> SystemMessage:
    """构建成员 Agent 的系统消息。

    组合 system_prompt + role_description + guidance_prompt + department objective。
    """
    parts: list[str] = []

    if agent.system_prompt:
        parts.append(agent.system_prompt)

    if agent.role_description:
        parts.append(f"\n你的角色：{agent.role_description}")

    if agent.guidance_prompt:
        parts.append(f"\n{agent.guidance_prompt}")

    if objective:
        parts.append(f"\n当前任务目标：{objective}")

    return SystemMessage(content="\n".join(parts))


def build_upstream_context(upstream_results: dict[str, Any] | None) -> str:
    """将上游结果格式化为可读文本，注入到成员 prompt 中。"""
    if not upstream_results:
        return ""

    parts: list[str] = []
    for step_id, result_package in upstream_results.items():
        if isinstance(result_package, dict):
            final_result = result_package.get("final_result", "")
            parts.append(f"## 上游 [{step_id}] 的分析结论\n\n{final_result}")

            data_attachments = result_package.get("data_attachments")
            if data_attachments:
                for att in data_attachments:
                    title = att.get("title", "数据")
                    content = att.get("content", "")
                    parts.append(f"### 附件：{title}\n\n{content}")
        elif isinstance(result_package, list):
            # upstream_results 可能是 list[DepartmentResultPackage]
            for pkg in result_package:
                if isinstance(pkg, dict):
                    final_result = pkg.get("final_result", "")
                    parts.append(f"## 上游 [{step_id}] 的分析结论\n\n{final_result}")
                    data_attachments = pkg.get("data_attachments")
                    if data_attachments:
                        for att in data_attachments:
                            title = att.get("title", "数据")
                            content = att.get("content", "")
                            parts.append(f"### 附件：{title}\n\n{content}")

    return "\n\n".join(parts)


def build_previous_outputs_context(previous_outputs: list[MemberOutput]) -> str:
    """将前序成员输出格式化为可读文本，用于累积注入。"""
    if not previous_outputs:
        return ""

    parts: list[str] = []
    for member in previous_outputs:
        parts.append(f"## {member.agent_name} 的分析\n\n{member.result.output}")

    return "\n\n".join(parts)


def build_member_context_messages(
    *,
    upstream_results: dict[str, Any] | None,
    previous_outputs: list[MemberOutput],
    is_first_member: bool,
    user_input: str | None = None,
) -> list[BaseMessage]:
    """构建成员执行时的上下文消息。

    按 design.md §4.1：
    - 第 1 个成员：注入 upstream_results + objective
    - 第 2+ 个成员：注入前序成员输出（累积注入），不再重复注入 upstream_results
    """
    messages: list[BaseMessage] = []

    if is_first_member:
        upstream_text = build_upstream_context(upstream_results)
        if upstream_text:
            messages.append(HumanMessage(content=f"以下是上游分析结果，请在此基础上开展工作：\n\n{upstream_text}"))
        elif user_input:
            messages.append(HumanMessage(content=user_input))
        else:
            messages.append(HumanMessage(content="请开始你的分析工作。"))
    else:
        prev_text = build_previous_outputs_context(previous_outputs)
        if prev_text:
            messages.append(
                HumanMessage(content=f"以下是团队其他成员的分析结果，请在此基础上继续工作：\n\n{prev_text}")
            )
        else:
            messages.append(HumanMessage(content="请开始你的分析工作。"))

    return messages


def build_manager_messages(
    *,
    manager: AgentConfig,
    department: DepartmentConfig,
    member_outputs: list[MemberOutput],
    upstream_results: dict[str, Any] | None,
) -> list[BaseMessage]:
    """构建 manager 收口的消息列表。

    manager 接收所有成员输出 + 上游结果 → 生成 final_result。
    """
    messages: list[BaseMessage] = []

    # System message
    system_parts: list[str] = []
    if manager.system_prompt:
        system_parts.append(manager.system_prompt)
    if manager.role_description:
        system_parts.append(f"\n你的角色：{manager.role_description}")

    system_parts.append(
        "\n你需要基于团队成员的分析结果，整理出一份完整、正式的结论文档。"
        "\n确保关键数据引用完整，结论清晰明确。"
    )
    messages.append(SystemMessage(content="\n".join(system_parts)))

    # 上游结果（给 manager 提供完整上下文）
    upstream_text = build_upstream_context(upstream_results)
    if upstream_text:
        messages.append(HumanMessage(content=f"上游分析背景：\n\n{upstream_text}"))

    # 成员输出
    member_text = build_previous_outputs_context(member_outputs)

    objective_text = f"任务目标：{department.objective}\n\n" if department.objective else ""

    messages.append(
        HumanMessage(
            content=(
                f"{objective_text}"
                f"以下是团队成员的分析结果，请整理为正式结论文档：\n\n{member_text}"
            )
        )
    )

    return messages
