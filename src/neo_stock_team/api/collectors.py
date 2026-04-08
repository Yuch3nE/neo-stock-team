from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.models.user import User
from neo_stock_team.repositories import collector as collector_repo
from neo_stock_team.repositories import workflow as workflow_repo
from neo_stock_team.schemas.collector import CollectorCreate, CollectorResponse, CollectorUpdate
from neo_stock_team.schemas.common import ToolSource

router = APIRouter(prefix="/api/collectors", tags=["collectors"])


def _serialize_tool_sources(tool_sources: list[ToolSource] | None) -> list[dict] | None:
    if tool_sources is None:
        return None
    return [tool_source.model_dump() for tool_source in tool_sources]


def _validate_exclusive_subset(
    *,
    tool_sources: list[dict] | None,
    exclusive_tool_sources: list[dict] | None,
) -> None:
    """验证 exclusive_tool_sources 是 tool_sources 的子集。

    规则概述：
    - 非 MCP 类型（local / api / skill）：使用 repr 精确匹配，
      exclusive 中的每一条都必须在 tool_sources 中完全相同地出现。
    - MCP 类型支持工具级粒度，匹配逻辑如下：

      tool_sources 侧：
        - 若某 server 的条目不带 tools（即 tools=None/[]），视为该 server **全部工具**均可用（ALL）。
        - 若某 server 的条目带 tools，则将多条同 server 条目的工具集取并集。

      exclusive_tool_sources 侧：
        - server 不在 tool_sources 中 → 报错。
        - tool_sources 包含该 server 的全部工具（ALL）→ exclusive 可以是整个 server 或其任意子集，均合法。
        - tool_sources 只包含该 server 的部分工具 → exclusive 必须提供 tools 且全部包含在该子集中；
          若 exclusive 想独占整个 server（tools=None/[]）则报错。

    抛出：
        HTTPException(422)：当 exclusive_tool_sources 不满足上述子集约束时。
    """
    _MCP_ALL = "ALL"
    allowed = tool_sources or []
    exclusive = exclusive_tool_sources or []

    # 分别构建非 MCP 精确匹配集合，以及 MCP server 的允许工具映射
    non_mcp_allowed: set[str] = set()
    mcp_allowed: dict[str, str | set[str]] = {}  # server_id -> "ALL" or set[str]

    for item in allowed:
        if item.get("type") != "mcp":
            non_mcp_allowed.add(repr(item))
        else:
            server_id: str = item.get("mcp_server_id") or item.get("uri") or ""
            tools = item.get("tools")
            if not tools:
                mcp_allowed[server_id] = _MCP_ALL
            elif mcp_allowed.get(server_id) != _MCP_ALL:
                existing = mcp_allowed.get(server_id, set())
                mcp_allowed[server_id] = (existing | set(tools)) if isinstance(existing, set) else set(tools)

    for item in exclusive:
        if item.get("type") != "mcp":
            if repr(item) not in non_mcp_allowed:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="exclusive_tool_sources_json 必须是 tool_sources_json 的子集",
                )
        else:
            server_id = item.get("mcp_server_id") or item.get("uri") or ""
            excl_tools = item.get("tools")
            allowed_val = mcp_allowed.get(server_id)

            if allowed_val is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="exclusive_tool_sources_json 必须是 tool_sources_json 的子集",
                )
            if allowed_val == _MCP_ALL:
                # tool_sources 包含整个 server，任何 exclusive 粒度均合法
                continue
            # tool_sources 只包含指定工具
            if not excl_tools:
                # exclusive 想独占整个 server，但 tool_sources 仅包含部分工具
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="exclusive_tool_sources_json 必须是 tool_sources_json 的子集",
                )
            missing = set(excl_tools) - allowed_val  # type: ignore[operator]
            if missing:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="exclusive_tool_sources_json 必须是 tool_sources_json 的子集",
                )


@router.post("", response_model=CollectorResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: CollectorCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    data = body.model_dump()
    data["tool_sources_json"] = _serialize_tool_sources(body.tool_sources_json)
    data["exclusive_tool_sources_json"] = _serialize_tool_sources(body.exclusive_tool_sources_json)
    _validate_exclusive_subset(
        tool_sources=data["tool_sources_json"],
        exclusive_tool_sources=data["exclusive_tool_sources_json"],
    )
    return await collector_repo.create_collector(session, owner_id=current_user.id, **data)


@router.get("", response_model=list[CollectorResponse])
async def list_all(
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    return await collector_repo.list_collectors(session, owner_id=owner_id)


@router.get("/{collector_id}", response_model=CollectorResponse)
async def get_one(
    collector_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    collector = await collector_repo.get_collector(session, collector_id, owner_id=owner_id)
    if collector is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Collector 不存在")
    return collector


@router.put("/{collector_id}", response_model=CollectorResponse)
async def update(
    collector_id: str,
    body: CollectorUpdate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    collector = await collector_repo.get_collector(session, collector_id, owner_id=owner_id)
    if collector is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Collector 不存在")

    data = body.model_dump(exclude_unset=True)
    if "tool_sources_json" in data:
        data["tool_sources_json"] = _serialize_tool_sources(body.tool_sources_json)
    if "exclusive_tool_sources_json" in data:
        data["exclusive_tool_sources_json"] = _serialize_tool_sources(body.exclusive_tool_sources_json)

    merged_tool_sources = data.get("tool_sources_json", collector.tool_sources_json)
    merged_exclusive = data.get("exclusive_tool_sources_json", collector.exclusive_tool_sources_json)
    _validate_exclusive_subset(tool_sources=merged_tool_sources, exclusive_tool_sources=merged_exclusive)

    return await collector_repo.update_collector(session, collector, **data)


@router.delete("/{collector_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    collector_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    collector = await collector_repo.get_collector(session, collector_id, owner_id=owner_id)
    if collector is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Collector 不存在")
    if await workflow_repo.exists_workflow_for_collector(session, collector_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Collector 已被 Workflow 引用，无法删除")
    await collector_repo.delete_collector(session, collector)
