from datetime import datetime

from pydantic import BaseModel, Field

from neo_stock_team.schemas.base import TimezoneResponseModel
from neo_stock_team.schemas.common import ToolSource


class CollectorCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128, description="Collector 名称")
    description: str | None = Field(default=None, description="可选描述")
    guidance_prompt: str | None = Field(default=None, description="指导 Collector 行为的系统提示词")
    llm_config_id: str | None = Field(default=None, description="引用已配置的 LLM；为 None 时使用系统默认")
    tool_sources_json: list[ToolSource] | None = Field(
        default=None,
        description=(
            "该 Collector 可使用的工具来源列表，支持四种类型："
            "local（内置本地工具）、mcp（MCP Server 工具，可通过 tools 字段限定具体工具）、"
            "api（API 工具）、skill（技能包）。"
        ),
    )
    exclusive_tool_sources_json: list[ToolSource] | None = Field(
        default=None,
        description=(
            "排他性工具来源子集：该列表内的工具在工作流执行时仅供本 Collector 使用，"
            "必须是 tool_sources_json 的子集。"
            "MCP 条目支持工具级粒度：可独占整个 server，或仅独占 server 下的指定工具，"
            "前提是 tool_sources_json 中已包含对应 server（全部工具或对应的指定工具）。"
        ),
    )


class CollectorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128, description="Collector 名称")
    description: str | None = Field(default=None, description="可选描述")
    guidance_prompt: str | None = Field(default=None, description="指导 Collector 行为的系统提示词")
    llm_config_id: str | None = Field(default=None, description="引用已配置的 LLM；为 None 时使用系统默认")
    tool_sources_json: list[ToolSource] | None = Field(
        default=None,
        description=(
            "该 Collector 可使用的工具来源列表，支持四种类型："
            "local（内置本地工具）、mcp（MCP Server 工具，可通过 tools 字段限定具体工具）、"
            "api（API 工具）、skill（技能包）。"
        ),
    )
    exclusive_tool_sources_json: list[ToolSource] | None = Field(
        default=None,
        description=(
            "排他性工具来源子集：该列表内的工具在工作流执行时仅供本 Collector 使用，"
            "必须是 tool_sources_json 的子集。"
            "MCP 条目支持工具级粒度：可独占整个 server，或仅独占 server 下的指定工具，"
            "前提是 tool_sources_json 中已包含对应 server（全部工具或对应的指定工具）。"
        ),
    )


class CollectorResponse(TimezoneResponseModel):
    id: str = Field(description="Collector 唯一标识")
    name: str = Field(description="Collector 名称")
    description: str | None = Field(default=None, description="可选描述")
    guidance_prompt: str | None = Field(default=None, description="指导 Collector 行为的系统提示词")
    llm_config_id: str | None = Field(default=None, description="引用的 LLM 配置 ID")
    tool_sources_json: list[ToolSource] | None = Field(
        default=None,
        description=(
            "该 Collector 可使用的工具来源列表，支持四种类型："
            "local（内置本地工具）、mcp（MCP Server 工具，可通过 tools 字段限定具体工具）、"
            "api（API 工具）、skill（技能包）。"
        ),
    )
    exclusive_tool_sources_json: list[ToolSource] | None = Field(
        default=None,
        description=(
            "排他性工具来源子集：该列表内的工具在工作流执行时仅供本 Collector 使用，"
            "必须是 tool_sources_json 的子集。"
        ),
    )
    owner_id: str = Field(description="所属用户 ID")
    created_at: datetime = Field(description="创建时间")
    updated_at: datetime = Field(description="最后更新时间")
