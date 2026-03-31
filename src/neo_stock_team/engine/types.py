"""M2 引擎内部类型定义。"""

from typing import Any, Literal, TypedDict


class DataAttachment(TypedDict):
    """结构化数据附件，由工具返回值自动收集。"""

    id: str
    type: Literal["table", "text", "list", "json"]
    title: str
    content: str


class AgentEvent(TypedDict):
    """Agent 执行过程中产生的流式事件。"""

    type: str
    data: dict[str, Any]


class AgentResult(TypedDict):
    """Agent 执行的最终结果。"""

    output: str
    data_attachments: list[DataAttachment]
