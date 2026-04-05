"""工具系统测试 — data_source_tool 装饰器、注册表、resolve_tool_sources。"""

from __future__ import annotations

import pytest

from neo_stock_team.tools.base import data_source_tool
from neo_stock_team.tools.registry import (
    _TOOL_REGISTRY,
    get_tool,
    list_tools,
    register_tool,
    resolve_tool_sources,
)


@pytest.fixture(autouse=True)
def _clean_registry():
    """每个测试前清空注册表。"""
    saved = dict(_TOOL_REGISTRY)
    _TOOL_REGISTRY.clear()
    yield
    _TOOL_REGISTRY.clear()
    _TOOL_REGISTRY.update(saved)


# --- @data_source_tool 装饰器测试 ---


def test_data_source_tool_marks_attributes():
    """装饰器正确设置 is_data_source、data_type、data_title。"""

    @data_source_tool(data_type="table", title="测试数据")
    def my_tool(x: str) -> str:
        """测试工具"""
        return x

    assert getattr(my_tool, "is_data_source", False) is True
    assert getattr(my_tool, "data_type", None) == "table"
    assert getattr(my_tool, "data_title", None) == "测试数据"


def test_data_source_tool_default_title_is_func_name():
    """未指定 title 时用函数名。"""

    @data_source_tool(data_type="json")
    def get_stock_data(symbol: str) -> str:
        """获取股票数据"""
        return symbol

    assert getattr(get_stock_data, "data_title", None) == "get_stock_data"


def test_data_source_tool_is_callable():
    """装饰后的工具仍然是可调用的 BaseTool。"""

    @data_source_tool(data_type="text", title="文本数据")
    def text_tool(query: str) -> str:
        """文本工具"""
        return f"result: {query}"

    result = text_tool.invoke({"query": "hello"})
    assert result == "result: hello"


# --- 注册表测试 ---


def test_register_and_get_tool():
    """注册后可通过名称获取。"""
    from langchain_core.tools import tool

    @tool
    def sample_tool(x: str) -> str:
        """示例"""
        return x

    register_tool(sample_tool)
    assert get_tool("sample_tool") is sample_tool


def test_get_tool_not_found():
    """未注册的工具返回 None。"""
    assert get_tool("nonexistent") is None


def test_list_tools():
    """列出所有已注册工具名。"""
    from langchain_core.tools import tool

    @tool
    def tool_a(x: str) -> str:
        """A"""
        return x

    @tool
    def tool_b(x: str) -> str:
        """B"""
        return x

    register_tool(tool_a)
    register_tool(tool_b)
    names = list_tools()
    assert "tool_a" in names
    assert "tool_b" in names


# --- resolve_tool_sources 测试 ---


async def test_resolve_tool_sources_local():
    """local 类型从注册表解析。"""
    from langchain_core.tools import tool

    @tool
    def my_local_tool(x: str) -> str:
        """本地工具"""
        return x

    register_tool(my_local_tool)
    tools = await resolve_tool_sources([{"type": "local", "name": "my_local_tool"}])
    assert len(tools) == 1
    assert tools[0].name == "my_local_tool"


async def test_resolve_tool_sources_local_not_found():
    """local 类型工具未注册时跳过。"""
    tools = await resolve_tool_sources([{"type": "local", "name": "missing_tool"}])
    assert len(tools) == 0


async def test_resolve_tool_sources_excludes_exact_matched_sources():
    """excluded_tool_sources 应按完整 source 精确剥离。"""
    from langchain_core.tools import tool

    @tool
    def collector_only_tool(x: str) -> str:
        """Collector 专属工具"""
        return x

    @tool
    def shared_tool(x: str) -> str:
        """共享工具"""
        return x

    register_tool(collector_only_tool)
    register_tool(shared_tool)

    tools = await resolve_tool_sources(
        [
            {"type": "local", "name": "collector_only_tool"},
            {"type": "local", "name": "shared_tool"},
        ],
        excluded_tool_sources=[{"type": "local", "name": "collector_only_tool"}],
    )

    assert [tool.name for tool in tools] == ["shared_tool"]


async def test_resolve_tool_sources_skill_skipped():
    """skill 类型在一期跳过。"""
    tools = await resolve_tool_sources([{"type": "skill", "skill_id": "some-skill"}])
    assert len(tools) == 0


async def test_resolve_tool_sources_unknown_type():
    """未知类型跳过。"""
    tools = await resolve_tool_sources([{"type": "unknown", "name": "x"}])
    assert len(tools) == 0


async def test_resolve_tool_sources_mcp_without_client():
    """MCP 类型但未提供 client 时跳过。"""
    tools = await resolve_tool_sources([{"type": "mcp", "uri": "http://localhost:3001"}])
    assert len(tools) == 0


class _FakeTool:
    def __init__(self, name: str):
        self.name = name


class _FakeMCPClient:
    def __init__(self, mapping: dict[str, list[_FakeTool]]):
        self.mapping = mapping

    def get_tools(self, server_name: str | None = None):
        if server_name is None:
            tools: list[_FakeTool] = []
            for values in self.mapping.values():
                tools.extend(values)
            return tools
        return list(self.mapping.get(server_name, []))


async def test_resolve_tool_sources_mcp_server_ref_all_tools():
    from neo_stock_team.tools.mcp_manager import get_mcp_source_server_name

    source = {"type": "mcp", "mcp_server_id": "server-123", "tools": None}
    server_name = get_mcp_source_server_name(source, index=0)
    client = _FakeMCPClient(
        {
            server_name: [
                _FakeTool(f"{server_name}_get_quote"),
                _FakeTool(f"{server_name}_get_news"),
            ]
        }
    )

    tools = await resolve_tool_sources([source], mcp_client=client)
    assert [tool.name for tool in tools] == [
        f"{server_name}_get_quote",
        f"{server_name}_get_news",
    ]


async def test_resolve_tool_sources_mcp_server_ref_filters_raw_tool_names():
    from neo_stock_team.tools.mcp_manager import get_mcp_source_server_name

    source = {"type": "mcp", "mcp_server_id": "server-123", "tools": ["get_news"]}
    server_name = get_mcp_source_server_name(source, index=0)
    client = _FakeMCPClient(
        {
            server_name: [
                _FakeTool(f"{server_name}_get_quote"),
                _FakeTool(f"{server_name}_get_news"),
            ]
        }
    )

    tools = await resolve_tool_sources([source], mcp_client=client)
    assert [tool.name for tool in tools] == [f"{server_name}_get_news"]


async def test_resolve_tool_sources_mcp_inline_uri_still_supported():
    from neo_stock_team.tools.mcp_manager import get_mcp_source_server_name

    source = {"type": "mcp", "uri": "http://localhost:3001/mcp", "tools": ["get_quote"]}
    server_name = get_mcp_source_server_name(source, index=0)
    client = _FakeMCPClient({server_name: [_FakeTool(f"{server_name}_get_quote")]})

    tools = await resolve_tool_sources([source], mcp_client=client)
    assert [tool.name for tool in tools] == [f"{server_name}_get_quote"]


async def test_resolve_tool_sources_api_requires_session():
    with pytest.raises(ValueError, match="数据库 session"):
        await resolve_tool_sources([{"type": "api", "api_tool_id": "tool-1"}])


async def test_resolve_tool_sources_api_from_db(db_session):
    from neo_stock_team.models.api_tool import APITool

    tool_record = APITool(
        id="tool-1",
        name="get_quote",
        description="获取行情",
        method="GET",
        url="https://api.example.com/quote/{symbol}",
        request_content_type="application/json",
        input_params=[
            {
                "name": "symbol",
                "description": "股票代码",
                "type": "string",
                "location": "path",
                "required": True,
                "fill_mode": "llm",
            }
        ],
        output_params=[],
        examples=[],
        owner_id="owner-1",
    )
    db_session.add(tool_record)
    await db_session.commit()

    tools = await resolve_tool_sources(
        [{"type": "api", "api_tool_id": "tool-1"}],
        session=db_session,
    )
    assert len(tools) == 1
    assert tools[0].name == "get_quote"
    assert getattr(tools[0], "is_data_source", False) is False


async def test_resolve_tool_sources_api_missing_raises(db_session):
    with pytest.raises(ValueError, match="API 工具不存在"):
        await resolve_tool_sources(
            [{"type": "api", "api_tool_id": "missing-tool"}],
            session=db_session,
        )


async def test_resolve_tool_sources_api_inactive_raises(db_session):
    from neo_stock_team.models.api_tool import APITool

    tool_record = APITool(
        id="tool-2",
        name="get_news",
        description="获取新闻",
        method="GET",
        url="https://api.example.com/news",
        request_content_type="application/json",
        input_params=[],
        output_params=[],
        examples=[],
        owner_id="owner-1",
        is_active=False,
    )
    db_session.add(tool_record)
    await db_session.commit()

    with pytest.raises(ValueError, match="已禁用"):
        await resolve_tool_sources(
            [{"type": "api", "api_tool_id": "tool-2"}],
            session=db_session,
        )
