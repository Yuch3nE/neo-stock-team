import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_agent_crud(client: AsyncClient, auth_headers: dict[str, str]):
    # Create
    resp = await client.post(
        "/api/agents",
        json={
            "name": "测试分析师",
            "role_description": "测试角色",
            "system_prompt": "你是一个测试分析师",
            "model_config_json": {"provider": "openai", "model": "gpt-4o"},
            "tool_sources_json": [{"type": "local", "name": "search"}],
        },
        headers=auth_headers,
    )
    assert resp.status_code == 201
    agent = resp.json()
    agent_id = agent["id"]
    assert agent["name"] == "测试分析师"
    assert agent["model_config_json"]["provider"] == "openai"
    assert len(agent["tool_sources_json"]) == 1

    # List
    resp = await client.get("/api/agents", headers=auth_headers)
    assert resp.status_code == 200
    agents = resp.json()
    assert len(agents) >= 1

    # Get
    resp = await client.get(f"/api/agents/{agent_id}", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["name"] == "测试分析师"

    # Update
    resp = await client.put(
        f"/api/agents/{agent_id}",
        json={"name": "已更新分析师"},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["name"] == "已更新分析师"

    # Delete
    resp = await client.delete(f"/api/agents/{agent_id}", headers=auth_headers)
    assert resp.status_code == 204

    # Verify deleted
    resp = await client.get(f"/api/agents/{agent_id}", headers=auth_headers)
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_department_crud(client: AsyncClient, auth_headers: dict[str, str]):
    # Create
    resp = await client.post(
        "/api/departments",
        json={
            "name": "研究部",
            "work_mode": "sequential",
            "objective": "研究分析",
            "member_agent_ids": ["agent-1", "agent-2"],
        },
        headers=auth_headers,
    )
    assert resp.status_code == 201
    dept = resp.json()
    dept_id = dept["id"]
    assert dept["name"] == "研究部"
    assert dept["member_agent_ids"] == ["agent-1", "agent-2"]

    # List
    resp = await client.get("/api/departments", headers=auth_headers)
    assert resp.status_code == 200

    # Get
    resp = await client.get(f"/api/departments/{dept_id}", headers=auth_headers)
    assert resp.status_code == 200

    # Update
    resp = await client.put(
        f"/api/departments/{dept_id}",
        json={"name": "分析部"},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["name"] == "分析部"

    # Delete
    resp = await client.delete(f"/api/departments/{dept_id}", headers=auth_headers)
    assert resp.status_code == 204


@pytest.mark.asyncio
async def test_workflow_crud(client: AsyncClient, auth_headers: dict[str, str]):
    # Create
    resp = await client.post(
        "/api/workflows",
        json={
            "name": "股票分析流程",
            "description": "测试流程",
            "steps": [
                {"id": "step1", "agent": "data_collector"},
                {"id": "step2", "department": "research_dept", "depends_on": ["step1"]},
            ],
        },
        headers=auth_headers,
    )
    assert resp.status_code == 201
    wf = resp.json()
    wf_id = wf["id"]
    assert wf["name"] == "股票分析流程"
    assert len(wf["steps"]) == 2

    # Get
    resp = await client.get(f"/api/workflows/{wf_id}", headers=auth_headers)
    assert resp.status_code == 200

    # Update
    resp = await client.put(
        f"/api/workflows/{wf_id}",
        json={"name": "更新后的流程"},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["name"] == "更新后的流程"

    # Delete
    resp = await client.delete(f"/api/workflows/{wf_id}", headers=auth_headers)
    assert resp.status_code == 204


@pytest.mark.asyncio
async def test_agent_unauthorized(client: AsyncClient):
    resp = await client.get("/api/agents")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_agent_not_found(client: AsyncClient, auth_headers: dict[str, str]):
    resp = await client.get("/api/agents/nonexistent-id", headers=auth_headers)
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_agent_guidance_copilot_respond(client: AsyncClient, auth_headers: dict[str, str], monkeypatch):
    config_resp = await client.post(
        "/api/llm-configs",
        json={
            "name": "Copilot Model",
            "provider": "openai",
            "model": "gpt-4o",
            "api_key": "sk-test-key-0000",
        },
        headers=auth_headers,
    )
    assert config_resp.status_code == 201
    llm_config_id = config_resp.json()["id"]

    async def mock_generate_guidance_copilot_response(**kwargs):
        assert kwargs["agent_context"]["name"] == "成长股研究员"
        assert kwargs["mode"] == "chat"
        assert kwargs["messages"][-1]["content"] == "强调风险披露和数据引用"
        return {
            "assistant_message": "我先帮你把分析边界和输出约束收紧。",
            "candidate_guidance_prompt": "请优先引用可验证数据，并在结论前补充风险提示。",
            "suggested_followups": ["需要偏短线还是中线？"],
        }

    monkeypatch.setattr(
        "neo_stock_team.api.agents.generate_guidance_copilot_response",
        mock_generate_guidance_copilot_response,
    )

    resp = await client.post(
        "/api/agents/guidance-copilot/respond",
        json={
            "copilot_llm_config_id": llm_config_id,
            "agent_context": {
                "name": "成长股研究员",
                "role_description": "关注高成长行业",
                "system_prompt": "你是一名成长股研究员。",
                "guidance_prompt": "",
            },
            "messages": [
                {"role": "user", "content": "这个 Agent 主要研究新能源链"},
                {"role": "assistant", "content": "收到，我会聚焦产业链和景气度。"},
                {"role": "user", "content": "强调风险披露和数据引用"},
            ],
            "mode": "chat",
        },
        headers=auth_headers,
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["assistant_message"] == "我先帮你把分析边界和输出约束收紧。"
    assert data["candidate_guidance_prompt"] == "请优先引用可验证数据，并在结论前补充风险提示。"
    assert data["suggested_followups"] == ["需要偏短线还是中线？"]


@pytest.mark.asyncio
async def test_agent_guidance_copilot_stream(client: AsyncClient, auth_headers: dict[str, str], monkeypatch):
    config_resp = await client.post(
        "/api/llm-configs",
        json={
            "name": "Copilot Stream Model",
            "provider": "openai",
            "model": "gpt-4o",
            "api_key": "sk-test-key-0000",
        },
        headers=auth_headers,
    )
    assert config_resp.status_code == 201
    llm_config_id = config_resp.json()["id"]

    async def mock_stream_guidance_copilot_response_events(**kwargs):
        assert kwargs["agent_context"]["name"] == "趋势跟踪分析师"
        assert kwargs["messages"][-1]["content"] == "请提高对回撤风险的敏感度"
        yield {"event": "assistant.delta", "data": {"delta": "先把"}}
        yield {"event": "assistant.delta", "data": {"delta": "风险阈值收紧。"}}
        yield {
            "event": "draft.ready",
            "data": {
                "candidate_guidance_prompt": "请优先识别趋势破坏信号，并在结论前明确回撤风险。",
                "suggested_followups": ["是否需要限制仓位建议？"],
            },
        }
        yield {
            "event": "completed",
            "data": {
                "assistant_message": "先把风险阈值收紧。",
                "candidate_guidance_prompt": "请优先识别趋势破坏信号，并在结论前明确回撤风险。",
                "suggested_followups": ["是否需要限制仓位建议？"],
            },
        }

    monkeypatch.setattr(
        "neo_stock_team.api.agents.stream_guidance_copilot_response_events",
        mock_stream_guidance_copilot_response_events,
    )

    async with client.stream(
        "POST",
        "/api/agents/guidance-copilot/stream",
        json={
            "copilot_llm_config_id": llm_config_id,
            "agent_context": {
                "name": "趋势跟踪分析师",
                "role_description": "关注趋势延续与止损纪律",
                "system_prompt": "你是一名趋势跟踪分析师。",
                "guidance_prompt": "",
            },
            "messages": [
                {"role": "user", "content": "这个 Agent 主要负责趋势股跟踪"},
                {"role": "assistant", "content": "收到，我会聚焦趋势延续和风险纪律。"},
                {"role": "user", "content": "请提高对回撤风险的敏感度"},
            ],
            "mode": "chat",
        },
        headers=auth_headers,
    ) as resp:
        assert resp.status_code == 200
        body = ""
        async for chunk in resp.aiter_text():
            body += chunk

    assert "event: assistant.delta" in body
    assert '"delta": "先把"' in body
    assert "event: draft.ready" in body
    assert '"candidate_guidance_prompt": "请优先识别趋势破坏信号，并在结论前明确回撤风险。"' in body
    assert "event: completed" in body
    assert '"assistant_message": "先把风险阈值收紧。"' in body
