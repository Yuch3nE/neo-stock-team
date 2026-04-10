from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from neo_stock_team.engine.agent import run_agent
from neo_stock_team.engine.events import (
    DEPARTMENT_COMPLETED,
    DEPARTMENT_MANAGER_START,
    DEPARTMENT_START,
    DepartmentEventEmitter,
)
from neo_stock_team.engine.llm import resolve_model_config
from neo_stock_team.engine.prompts import build_manager_messages
from neo_stock_team.engine.types import DepartmentResultPackage
from neo_stock_team.engine.work_modes import get_work_mode
from neo_stock_team.engine.work_modes.base import AgentConfig, DepartmentConfig
from neo_stock_team.tools.registry import resolve_tool_sources

if TYPE_CHECKING:
    from langchain_mcp_adapters.client import MultiServerMCPClient
    from sqlalchemy.ext.asyncio import AsyncSession

    from neo_stock_team.engine.events import EventEmitter

    # DepartmentEventEmitter 也兼容 EventEmitter 接口
    AnyEventEmitter = EventEmitter | DepartmentEventEmitter

logger = logging.getLogger(__name__)

AUTO_DEPT_PREFIX = "__auto_dept_"


def is_auto_department(department_id: str) -> bool:
    """检查是否为 Agent step 自动包装的合成 Department。"""
    return department_id.startswith(AUTO_DEPT_PREFIX)


def make_auto_department_id(agent_id: str) -> str:
    """为 Agent step 生成合成 Department ID。"""
    return f"{AUTO_DEPT_PREFIX}{agent_id}"


def _agent_config_from_model(agent) -> AgentConfig:
    """从 SQLAlchemy Agent 模型转换为 AgentConfig。"""
    return AgentConfig(
        id=agent.id,
        name=agent.name,
        system_prompt=agent.system_prompt,
        role_description=agent.role_description,
        guidance_prompt=agent.guidance_prompt,
        llm_config_id=agent.llm_config_id,
        tool_sources=agent.tool_sources_json,
    )


def _department_config_from_model(dept) -> DepartmentConfig:
    """从 SQLAlchemy Department 模型转换为 DepartmentConfig。"""
    return DepartmentConfig(
        id=dept.id,
        name=dept.name,
        work_mode=dept.work_mode,
        objective=dept.objective,
        member_agent_ids=dept.member_agent_ids or [],
        manager_agent_id=dept.manager_agent_id,
        judge_agent_id=dept.judge_agent_id,
        debate_rounds=dept.debate_rounds,
    )


def _is_simplified_path(department: DepartmentConfig) -> bool:
    """判断是否走单人 Department 简化路径。

    条件：auto_dept 前缀 或 单成员且无 manager。
    """
    if is_auto_department(department.id):
        return True
    return len(department.member_agent_ids) == 1 and department.manager_agent_id is None


async def run_department(
    *,
    department_id: str,
    step_id: str,
    upstream_results: dict[str, Any] | None = None,
    user_input: str | None = None,
    excluded_tool_sources: list[dict[str, Any]] | None = None,
    session: AsyncSession,
    event_emitter: EventEmitter | None = None,
    mcp_client: MultiServerMCPClient | None = None,
    workflow_started_at: str | None = None,
) -> DepartmentResultPackage:
    """Department 执行高层入口（生产路径）。

    从 DB 加载配置后委托给 _execute_department。
    """
    from neo_stock_team.repositories.agent import get_agent
    from neo_stock_team.repositories.department import get_department

    if is_auto_department(department_id):
        # 自动包装：从 department_id 中提取 agent_id
        agent_id = department_id[len(AUTO_DEPT_PREFIX) :]
        agent_model = await get_agent(session, agent_id)
        if agent_model is None:
            msg = f"Agent {agent_id!r} 未找到"
            raise ValueError(msg)
        agent_cfg = _agent_config_from_model(agent_model)
        dept_cfg = DepartmentConfig(
            id=department_id,
            name=f"auto_{agent_cfg.name}",
            work_mode="sequential",
            objective=None,
            member_agent_ids=[agent_id],
            manager_agent_id=None,
        )
        agent_configs = {agent_id: agent_cfg}
    else:
        dept_model = await get_department(session, department_id)
        if dept_model is None:
            msg = f"Department {department_id!r} 未找到"
            raise ValueError(msg)
        dept_cfg = _department_config_from_model(dept_model)

        # 加载所有相关 Agent
        agent_ids = list(dept_cfg.member_agent_ids)
        if dept_cfg.manager_agent_id:
            agent_ids.append(dept_cfg.manager_agent_id)
        if dept_cfg.judge_agent_id:
            agent_ids.append(dept_cfg.judge_agent_id)
        from neo_stock_team.repositories.agent import list_agents_by_ids
        agent_map = await list_agents_by_ids(session, agent_ids)
        missing = [aid for aid in agent_ids if aid not in agent_map]
        if missing:
            msg = f"Agent {missing!r} 未找到"
            raise ValueError(msg)
        agent_configs = {aid: _agent_config_from_model(agent_map[aid]) for aid in agent_ids}

    return await execute_department(
        department=dept_cfg,
        step_id=step_id,
        agent_configs=agent_configs,
        upstream_results=upstream_results,
        user_input=user_input,
        excluded_tool_sources=excluded_tool_sources,
        session=session,
        event_emitter=event_emitter,
        mcp_client=mcp_client,
        workflow_started_at=workflow_started_at,
    )


async def execute_department(
    *,
    department: DepartmentConfig,
    step_id: str,
    agent_configs: dict[str, AgentConfig],
    upstream_results: dict[str, Any] | None = None,
    user_input: str | None = None,
    excluded_tool_sources: list[dict[str, Any]] | None = None,
    session: AsyncSession | None = None,
    event_emitter: EventEmitter | None = None,
    mcp_client: MultiServerMCPClient | None = None,
    workflow_started_at: str | None = None,
) -> DepartmentResultPackage:
    """Department 执行纯逻辑入口（可测试路径）。

    标准路径：work_mode.run_collaboration() → manager 收口 → final_result
    简化路径：单 Agent 直接执行 → 输出即 final_result
    """
    if event_emitter:
        event_emitter.emit(
            DEPARTMENT_START,
            {"department_id": department.id, "department_name": department.name, "step_id": step_id},
        )

    # 创建带 department 上下文的 event emitter，传给 agent 执行器
    dept_emitter = (
        DepartmentEventEmitter(event_emitter, department.id, department.name, step_id=step_id)
        if event_emitter
        else None
    )

    if _is_simplified_path(department):
        result_package = await _execute_simplified(
            department=department,
            step_id=step_id,
            agent_configs=agent_configs,
            upstream_results=upstream_results,
            user_input=user_input,
            excluded_tool_sources=excluded_tool_sources,
            session=session,
            event_emitter=dept_emitter,
            mcp_client=mcp_client,
            workflow_started_at=workflow_started_at,
        )
    else:
        result_package = await _execute_standard(
            department=department,
            step_id=step_id,
            agent_configs=agent_configs,
            upstream_results=upstream_results,
            user_input=user_input,
            excluded_tool_sources=excluded_tool_sources,
            session=session,
            event_emitter=dept_emitter,
            mcp_client=mcp_client,
            workflow_started_at=workflow_started_at,
        )

    if event_emitter:
        event_emitter.emit(
            DEPARTMENT_COMPLETED,
            {
                "department_id": department.id,
                "step_id": step_id,
                "final_result_preview": result_package["final_result"][:200],
                "final_result": result_package["final_result"],
            },
        )

    return result_package


async def _execute_simplified(
    *,
    department: DepartmentConfig,
    step_id: str,
    agent_configs: dict[str, AgentConfig],
    upstream_results: dict[str, Any] | None,
    user_input: str | None,
    excluded_tool_sources: list[dict[str, Any]] | None,
    session: AsyncSession | None,
    event_emitter: EventEmitter | DepartmentEventEmitter | None,
    mcp_client: MultiServerMCPClient | None,
    workflow_started_at: str | None = None,
) -> DepartmentResultPackage:
    """单人 Department 简化路径：Agent 输出即 final_result，跳过 manager 收口。"""
    from neo_stock_team.engine.prompts import build_member_context_messages, build_member_system_message

    agent_id = department.member_agent_ids[0]
    agent = agent_configs[agent_id]

    model = await resolve_model_config(agent.llm_config_id, session)

    tools = await resolve_tool_sources(
        agent.tool_sources or [],
        session=session,
        mcp_client=mcp_client,
        excluded_tool_sources=excluded_tool_sources,
    )

    system_msg = build_member_system_message(agent, department.objective, current_datetime=workflow_started_at)
    context_msgs = build_member_context_messages(
        upstream_results=upstream_results,
        previous_outputs=[],
        is_first_member=True,
        user_input=user_input,
    )
    messages = [system_msg, *context_msgs]

    result = await run_agent(
        model=model,
        tools=tools,
        messages=messages,
        event_emitter=event_emitter,
    )

    logger.info("simplified department %s: Agent %s 完成", department.id, agent.name)

    return DepartmentResultPackage(
        department_id=department.id,
        step_id=step_id,
        final_result=result.output,
        data_attachments=result.data_attachments,
        completed_at=datetime.now(UTC).isoformat(),
    )


async def _execute_standard(
    *,
    department: DepartmentConfig,
    step_id: str,
    agent_configs: dict[str, AgentConfig],
    upstream_results: dict[str, Any] | None,
    user_input: str | None,
    excluded_tool_sources: list[dict[str, Any]] | None,
    session: AsyncSession | None,
    event_emitter: EventEmitter | DepartmentEventEmitter | None,
    mcp_client: MultiServerMCPClient | None,
    workflow_started_at: str | None = None,
) -> DepartmentResultPackage:
    """标准路径：WorkMode 协作 → manager 收口 → final_result。"""
    # 1. 执行协作
    work_mode = get_work_mode(department.work_mode)
    work_mode.validate_config(department)

    collab_result = await work_mode.run_collaboration(
        department=department,
        agent_configs=agent_configs,
        upstream_results=upstream_results,
        excluded_tool_sources=excluded_tool_sources,
        session=session,
        user_input=user_input,
        event_emitter=event_emitter,
        mcp_client=mcp_client,
        workflow_started_at=workflow_started_at,
    )

    # 2. Manager 收口（如果没有 manager，则直接使用协作结果）
    manager_id = department.manager_agent_id
    if manager_id is None:
        # 无 manager：直接将协作结果（extra_context 或拼接 member 输出）作为 final_result
        if collab_result.extra_context:
            final_text = collab_result.extra_context
        else:
            final_text = "\n\n".join(
                f"## {mo.agent_name}\n{mo.result.output}" for mo in collab_result.member_outputs if not mo.result.is_failed
            )
        logger.info(
            "standard department %s: %d 成员完成, 无 manager 直接输出",
            department.id,
            len(collab_result.member_outputs),
        )
        return DepartmentResultPackage(
            department_id=department.id,
            step_id=step_id,
            final_result=final_text,
            data_attachments=list(collab_result.data_attachments) if collab_result.data_attachments else None,
            completed_at=datetime.now(UTC).isoformat(),
        )

    manager = agent_configs.get(manager_id)
    if manager is None:
        msg = f"Manager Agent {manager_id!r} 未找到"
        raise ValueError(msg)

    if event_emitter:
        event_emitter.emit(
            DEPARTMENT_MANAGER_START,
            {
                "department_id": department.id,
                "step_id": step_id,
                "manager_id": manager_id,
                "manager_name": manager.name,
            },
        )

    manager_model = await resolve_model_config(manager.llm_config_id, session)

    manager_tools = await resolve_tool_sources(
        manager.tool_sources or [],
        session=session,
        mcp_client=mcp_client,
        excluded_tool_sources=excluded_tool_sources,
    )

    # §17.3：检查成员失败情况，注入失败通知给 manager
    failed_members = [mo for mo in collab_result.member_outputs if mo.result.is_failed]
    failure_notice: str | None = None
    if failed_members:
        notices = [
            f"- 成员 {mo.agent_name}（{mo.agent_id}）执行失败: {mo.result.error_message or '未知错误'}"
            for mo in failed_members
        ]
        failure_notice = "## 注意：以下成员执行失败\n\n" + "\n".join(notices) + "\n\n请基于其余成员结果尽力完成收口。"
        logger.warning(
            "standard department %s: %d/%d 成员失败，通知 manager",
            department.id,
            len(failed_members),
            len(collab_result.member_outputs),
        )

    extra_ctx = collab_result.extra_context
    if failure_notice:
        extra_ctx = (extra_ctx + "\n\n" + failure_notice) if extra_ctx else failure_notice

    manager_messages = build_manager_messages(
        manager=manager,
        department=department,
        member_outputs=collab_result.member_outputs,
        upstream_results=upstream_results,
        extra_context=extra_ctx,
        current_datetime=workflow_started_at,
    )

    manager_result = await run_agent(
        model=manager_model,
        tools=manager_tools,
        messages=manager_messages,
        event_emitter=event_emitter,
    )
    all_attachments = list(collab_result.data_attachments)
    if manager_result.data_attachments:
        all_attachments.extend(manager_result.data_attachments)

    logger.info(
        "standard department %s: %d 成员完成, manager %s 收口完成",
        department.id,
        len(collab_result.member_outputs),
        manager.name,
    )

    return DepartmentResultPackage(
        department_id=department.id,
        step_id=step_id,
        final_result=manager_result.output,
        data_attachments=all_attachments if all_attachments else None,
        completed_at=datetime.now(UTC).isoformat(),
    )
