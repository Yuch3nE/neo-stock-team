from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from neo_stock_team.engine.types import AgentResult, DataAttachment

if TYPE_CHECKING:
    from langchain_mcp_adapters.client import MultiServerMCPClient
    from sqlalchemy.ext.asyncio import AsyncSession

    from neo_stock_team.engine.events import DepartmentEventEmitter, EventEmitter


@dataclass
class MemberOutput:
    agent_id: str
    agent_name: str
    result: AgentResult


@dataclass
class CollaborationResult:
    member_outputs: list[MemberOutput] = field(default_factory=list)
    data_attachments: list[DataAttachment] = field(default_factory=list)
    extra_context: str | None = None


@dataclass
class AgentConfig:
    """Department 执行器使用的 Agent 配置快照，与 DB 模型解耦。"""

    id: str
    name: str
    system_prompt: str
    role_description: str | None = None
    guidance_prompt: str | None = None
    llm_config_id: str | None = None
    tool_sources: list[dict[str, Any]] | None = None


@dataclass
class DepartmentConfig:
    """Department 执行器使用的配置快照，与 DB 模型解耦。"""

    id: str
    name: str
    work_mode: str
    objective: str | None = None
    member_agent_ids: list[str] = field(default_factory=list)
    manager_agent_id: str | None = None
    judge_agent_id: str | None = None
    debate_rounds: int | None = None


class WorkMode(ABC):
    """工作模式抽象基类。

    每个工作模式实现两个方法：
    - validate_config: 校验 Department 配置是否满足该模式要求
    - run_collaboration: 执行内部协作，返回 CollaborationResult 交给外层 manager 收口
    """

    @abstractmethod
    def validate_config(self, department: DepartmentConfig) -> None:
        """校验 Department 配置。不满足时抛出 ValueError。"""

    @abstractmethod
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
        """执行内部协作。

        Args:
            department: Department 配置
            agent_configs: agent_id → AgentConfig 映射（包含所有成员 Agent）
            upstream_results: 上游 step 结果包（step_id → DepartmentResultPackage）
            session: 数据库会话（解析 llm_config_id 时需要）
            event_emitter: 事件发射器
            mcp_client: MCP 客户端（可选）

        Returns:
            CollaborationResult 包含所有成员输出和合并后的 data_attachments
        """
