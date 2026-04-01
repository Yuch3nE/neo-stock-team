from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal, TypedDict

if TYPE_CHECKING:
    from langchain_core.messages import BaseMessage
    from langmem.short_term import RunningSummary


class DataAttachment(TypedDict):
    id: str
    type: Literal["table", "text", "list", "json"]
    title: str
    content: str


class DepartmentResultPackage(TypedDict):
    department_id: str
    step_id: str
    final_result: str
    data_attachments: list[DataAttachment] | None
    completed_at: str


@dataclass
class AgentResult:
    output: str
    data_attachments: list[DataAttachment] | None = None
    messages: list[BaseMessage] = field(default_factory=list)
    running_summary: RunningSummary | None = None
    is_failed: bool = False
    error_message: str | None = None
