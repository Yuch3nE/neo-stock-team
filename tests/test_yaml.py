
import pytest
import yaml
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_yaml_import_dry_run(client: AsyncClient, auth_headers: dict[str, str]):
    yaml_content = yaml.dump({
        "version": "1",
        "agents": [
            {
                "id": "test_agent",
                "name": "测试Agent",
                "system_prompt": "你好",
                "model": {"provider": "openai", "model": "gpt-4o"},
            }
        ],
    })
    resp = await client.post(
        "/api/config/import?dry_run=true",
        files={"file": ("config.yaml", yaml_content.encode(), "application/x-yaml")},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "valid"
    assert data["agents"] == 1
    assert data["collectors"] == 0


@pytest.mark.asyncio
async def test_yaml_import_and_export(client: AsyncClient, auth_headers: dict[str, str]):
    yaml_data = {
        "version": "1",
        "mcp_servers": [
            {
                "id": "yaml_finance_mcp",
                "name": "YAML 财报 MCP",
                "transport_type": "streamable_http",
                "uri": "http://localhost:3001/mcp",
                "headers": {"Authorization": "Bearer secret-token"},
            }
        ],
        "api_tools": [
            {
                "id": "yaml_quote_api",
                "name": "search_attractions",
                "description": "查询景点",
                "method": "POST",
                "url": "https://api.example.com/attractions/{city}",
                "request_content_type": "application/json",
                "input_params": [
                    {
                        "name": "city",
                        "description": "城市名称",
                        "type": "string",
                        "location": "path",
                        "required": True,
                        "fill_mode": "llm",
                    },
                    {
                        "name": "keyword",
                        "description": "景点关键词",
                        "type": "string",
                        "location": "body",
                        "required": False,
                        "fill_mode": "llm",
                    },
                ],
                "output_params": [
                    {
                        "name": "city",
                        "description": "城市名称",
                        "type": "string",
                        "children": [],
                    },
                    {
                        "name": "attractions",
                        "description": "景点列表",
                        "type": "array",
                        "children": [],
                    },
                ],
                "examples": [
                    {
                        "query": "帮我找杭州热门景点",
                        "input_param": "city",
                        "value": "杭州",
                    }
                ],
                "is_data_source": True,
                "data_type": "json",
            }
        ],
        "agents": [
            {
                "id": "yaml_agent_1",
                "name": "YAML分析师",
                "system_prompt": "你是测试分析师",
                "model": {"provider": "openai", "model": "gpt-4o"},
                "tool_sources": [
                    {"type": "local", "name": "search"},
                    {"type": "mcp", "mcp_server_id": "yaml_finance_mcp", "tools": None},
                    {"type": "api", "api_tool_id": "yaml_quote_api"},
                ],
            }
        ],
        "departments": [
            {
                "id": "yaml_dept_1",
                "name": "YAML研究部",
                "work_mode": "sequential",
                "members": ["yaml_agent_1"],
            }
        ],
        "collectors": [
            {
                "id": "yaml_collector_1",
                "name": "YAML采集器",
                "guidance_prompt": "先准备基础数据",
                "model": {"provider": "openai", "model": "gpt-4o"},
                "tool_sources": [
                    {"type": "local", "name": "search_stock_info"},
                    {"type": "api", "api_tool_id": "yaml_quote_api"},
                ],
                "exclusive_tool_sources": [{"type": "local", "name": "search_stock_info"}],
            }
        ],
        "workflow": {
            "name": "YAML测试流程",
            "description": "导入测试",
            "collector_id": "yaml_collector_1",
            "steps": [{"id": "step1", "department": "yaml_dept_1"}],
        },
    }
    yaml_content = yaml.dump(yaml_data, allow_unicode=True)

    # Import
    resp = await client.post(
        "/api/config/import",
        files={"file": ("config.yaml", yaml_content.encode(), "application/x-yaml")},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    result = resp.json()
    assert len(result["agents"]) == 1
    assert len(result["collectors"]) == 1
    assert result["agents"][0]["action"] == "created"
    assert result["workflow"]["action"] == "created"

    # Verify Agent was created
    resp = await client.get("/api/agents", headers=auth_headers)
    agents = resp.json()
    imported_agent = [a for a in agents if a["name"] == "YAML分析师"]
    assert len(imported_agent) == 1

    # Export
    wf_id = result["workflow"]["id"]
    resp = await client.get(f"/api/config/export?scope=workflow&id={wf_id}", headers=auth_headers)
    assert resp.status_code == 200
    exported = yaml.safe_load(resp.content)
    assert exported["version"] == "1"
    assert exported["workflow"]["name"] == "YAML测试流程"
    assert exported["workflow"]["collector_id"] == "yaml_collector_1"
    assert exported["mcp_servers"][0]["id"] == "yaml_finance_mcp"
    assert "headers" not in exported["mcp_servers"][0]
    assert exported["agents"][0]["tool_sources"][1]["mcp_server_id"] == "yaml_finance_mcp"
    assert exported["agents"][0]["tool_sources"][2]["api_tool_id"] == "yaml_quote_api"
    assert exported["collectors"][0]["id"] == "yaml_collector_1"
    assert exported["collectors"][0]["exclusive_tool_sources"][0]["name"] == "search_stock_info"
    assert exported["api_tools"][0]["id"] == "yaml_quote_api"
    assert exported["api_tools"][0]["request_content_type"] == "application/json"
    assert exported["api_tools"][0]["input_params"][0]["location"] == "path"
    assert exported["api_tools"][0]["output_params"][1]["name"] == "attractions"


@pytest.mark.asyncio
async def test_yaml_import_invalid(client: AsyncClient, auth_headers: dict[str, str]):
    resp = await client.post(
        "/api/config/import",
        files={"file": ("bad.yaml", b"not: [valid: yaml: structure", "application/x-yaml")},
        headers=auth_headers,
    )
    assert resp.status_code in (400, 422)
