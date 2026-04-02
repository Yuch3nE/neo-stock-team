"""Department 执行器测试（含 sequential 协作和简化路径）。"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import pytest
from langchain_core.messages import AIMessageChunk

from neo_stock_team.engine.department import (
    AUTO_DEPT_PREFIX,
    execute_department,
    is_auto_department,
    make_auto_department_id,
)
from neo_stock_team.engine.events import (
    AGENT_COMPLETED,
    AGENT_STREAMING_DELTA,
    DEPARTMENT_COMPLETED,
    DEPARTMENT_MANAGER_START,
    DEPARTMENT_MEMBER_COMPLETED,
    DEPARTMENT_MEMBER_START,
    DEPARTMENT_START,
    EventEmitter,
)
from neo_stock_team.engine.work_modes.base import AgentConfig, DepartmentConfig


def _make_mock_model(responses: list[AIMessageChunk]) -> MagicMock:
    """创建一个 mock LLM 模型，按顺序返回 responses。"""
    model = MagicMock()
    call_count = 0

    def bind_tools(tools):
        return model

    model.bind_tools = bind_tools

    async def astream(messages):
        nonlocal call_count
        if call_count < len(responses):
            chunk = responses[call_count]
            call_count += 1
            yield chunk

    model.astream = astream
    return model


def _make_agent_config(agent_id: str, name: str = "测试Agent") -> AgentConfig:
    return AgentConfig(
        id=agent_id,
        name=name,
        system_prompt=f"你是{name}",
    )


def _make_model_resolver(factory):
    async def _resolve(model_config_dict, session=None):
        return factory(model_config_dict)

    return _resolve


# --- auto department 辅助函数测试 ---


def test_is_auto_department():
    assert is_auto_department("__auto_dept_agent1") is True
    assert is_auto_department("dept1") is False
    assert is_auto_department("") is False


def test_make_auto_department_id():
    assert make_auto_department_id("agent1") == "__auto_dept_agent1"
    assert make_auto_department_id("abc-123").startswith(AUTO_DEPT_PREFIX)


# --- 简化路径测试 ---


async def test_simplified_path_single_agent(monkeypatch):
    """单人 Department（无 manager）走简化路径，Agent 输出即 final_result。"""
    response = AIMessageChunk(content="分析结论：股价看涨")
    mock_model = _make_mock_model([response])

    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(lambda _: mock_model),
    )

    dept = DepartmentConfig(
        id="dept_single",
        name="单人部门",
        work_mode="sequential",
        objective="分析股价",
        member_agent_ids=["agent1"],
        manager_agent_id=None,
    )
    agent_configs = {"agent1": _make_agent_config("agent1", "分析师A")}

    result = await execute_department(
        department=dept,
        step_id="step1",
        agent_configs=agent_configs,
    )

    assert result["department_id"] == "dept_single"
    assert result["step_id"] == "step1"
    assert "看涨" in result["final_result"]
    assert result["completed_at"]


async def test_simplified_path_auto_dept(monkeypatch):
    """__auto_dept_ 前缀走简化路径。"""
    response = AIMessageChunk(content="预取数据完成")
    mock_model = _make_mock_model([response])

    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(lambda _: mock_model),
    )

    auto_dept_id = make_auto_department_id("prefetch_agent")
    dept = DepartmentConfig(
        id=auto_dept_id,
        name="auto_prefetch",
        work_mode="sequential",
        member_agent_ids=["prefetch_agent"],
        manager_agent_id=None,
    )
    agent_configs = {"prefetch_agent": _make_agent_config("prefetch_agent", "预取助手")}

    result = await execute_department(
        department=dept,
        step_id="step_prefetch",
        agent_configs=agent_configs,
    )

    assert result["department_id"] == auto_dept_id
    assert "预取数据完成" in result["final_result"]


async def test_simplified_path_resolves_llm_config_id(monkeypatch):
    """简化路径引用 llm_config_id 时，应通过解析器创建模型。"""
    response = AIMessageChunk(content="配置模型输出")
    resolved_model = _make_mock_model([response])
    resolve_model = AsyncMock(return_value=resolved_model)

    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        resolve_model,
    )

    dept = DepartmentConfig(
        id="dept_single_config_ref",
        name="单人引用配置",
        work_mode="sequential",
        objective="分析股价",
        member_agent_ids=["agent1"],
        manager_agent_id=None,
    )
    agent = AgentConfig(
        id="agent1",
        name="分析师A",
        system_prompt="你是分析师A",
        model_config_dict={"provider": "", "model": "", "llm_config_id": "cfg_1"},
    )
    session = MagicMock()

    result = await execute_department(
        department=dept,
        step_id="step_cfg_ref",
        agent_configs={"agent1": agent},
        session=session,
    )

    resolve_model.assert_awaited_once_with(agent.model_config_dict, session)
    assert result["final_result"] == "配置模型输出"


# --- 标准路径测试 ---


async def test_standard_path_3_members_with_manager(monkeypatch):
    """标准路径：3 成员 + manager，验证 manager 收口和 DepartmentResultPackage 结构。"""
    # 3 个成员各自返回分析 + manager 收口
    responses = [
        AIMessageChunk(content="成员A分析：基本面良好"),
        AIMessageChunk(content="成员B分析：市场趋势向上"),
        AIMessageChunk(content="成员C分析：事件驱动利好"),
        AIMessageChunk(content="综合结论：多维度看好该股票"),
    ]

    call_idx = 0

    def make_model_for_call(_config):
        nonlocal call_idx
        model = _make_mock_model([responses[call_idx]])
        call_idx += 1
        return model

    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_model_config",
        _make_model_resolver(make_model_for_call),
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(make_model_for_call),
    )

    dept = DepartmentConfig(
        id="research_dept",
        name="研究部门",
        work_mode="sequential",
        objective="形成研究结论",
        member_agent_ids=["agentA", "agentB", "agentC"],
        manager_agent_id="manager1",
    )
    agent_configs = {
        "agentA": _make_agent_config("agentA", "基本面分析师"),
        "agentB": _make_agent_config("agentB", "市场分析师"),
        "agentC": _make_agent_config("agentC", "事件分析师"),
        "manager1": _make_agent_config("manager1", "研究经理"),
    }

    result = await execute_department(
        department=dept,
        step_id="step_research",
        agent_configs=agent_configs,
    )

    assert result["department_id"] == "research_dept"
    assert result["step_id"] == "step_research"
    assert "综合结论" in result["final_result"]
    assert result["completed_at"]


async def test_standard_path_resolves_llm_config_id_for_member_and_manager(monkeypatch):
    """标准路径引用 llm_config_id 时，成员和 manager 都应走解析器。"""
    from neo_stock_team.engine.types import AgentResult

    member_model = MagicMock(name="member_model")
    manager_model = MagicMock(name="manager_model")
    resolve_member_model = AsyncMock(return_value=member_model)
    resolve_manager_model = AsyncMock(return_value=manager_model)

    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_model_config",
        resolve_member_model,
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        resolve_manager_model,
    )

    async def mock_member_run_agent(model, tools, messages, **kwargs):
        assert model is member_model
        return AgentResult(output="成员分析结果", messages=messages)

    async def mock_manager_run_agent(model, tools, messages, **kwargs):
        assert model is manager_model
        return AgentResult(output="经理综合结论", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.sequential.run_agent", mock_member_run_agent)
    monkeypatch.setattr("neo_stock_team.engine.department.run_agent", mock_manager_run_agent)

    dept = DepartmentConfig(
        id="dept_config_ref",
        name="引用配置部门",
        work_mode="sequential",
        objective="形成研究结论",
        member_agent_ids=["agentA"],
        manager_agent_id="manager1",
    )
    agent_configs = {
        "agentA": AgentConfig(
            id="agentA",
            name="分析师A",
            system_prompt="你是分析师A",
            model_config_dict={"provider": "", "model": "", "llm_config_id": "cfg_member"},
        ),
        "manager1": AgentConfig(
            id="manager1",
            name="研究经理",
            system_prompt="你是研究经理",
            model_config_dict={"provider": "", "model": "", "llm_config_id": "cfg_manager"},
        ),
    }
    session = MagicMock()

    result = await execute_department(
        department=dept,
        step_id="step_config_ref",
        agent_configs=agent_configs,
        session=session,
    )

    resolve_member_model.assert_awaited_once_with(agent_configs["agentA"].model_config_dict, session)
    resolve_manager_model.assert_awaited_once_with(agent_configs["manager1"].model_config_dict, session)
    assert result["final_result"] == "经理综合结论"


# --- data_attachments 合并测试 ---


async def test_data_attachments_merged(monkeypatch):
    """data_source_tool 产出的 data_attachments 应合并到最终结果包。"""
    from neo_stock_team.tools.base import data_source_tool

    @data_source_tool(data_type="table", title="财务数据")
    def get_finance(symbol: str) -> str:
        """获取财务数据"""
        return '{"revenue": "1200亿"}'

    # 成员调用 data_source_tool
    tool_call_response = AIMessageChunk(
        content="",
        tool_calls=[{"name": "get_finance", "args": {"symbol": "600519"}, "id": "call_1"}],
    )
    member_final = AIMessageChunk(content="数据搜集完成")
    manager_final = AIMessageChunk(content="综合报告")

    call_idx = 0
    models = [
        _make_mock_model([tool_call_response, member_final]),
        _make_mock_model([manager_final]),
    ]

    def make_model(_config):
        nonlocal call_idx
        m = models[call_idx]
        call_idx += 1
        return m

    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_model_config",
        _make_model_resolver(make_model),
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(make_model),
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_tool_sources",
        lambda sources, **kw: _async_return([get_finance]),
    )

    dept = DepartmentConfig(
        id="data_dept",
        name="数据部门",
        work_mode="sequential",
        objective="搜集数据",
        member_agent_ids=["collector"],
        manager_agent_id="organizer",
    )
    agent_configs = {
        "collector": AgentConfig(
            id="collector",
            name="数据搜集员",
            system_prompt="搜集数据",
            tool_sources=[{"type": "local", "name": "get_finance"}],
        ),
        "organizer": _make_agent_config("organizer", "数据整理员"),
    }

    result = await execute_department(
        department=dept,
        step_id="step_data",
        agent_configs=agent_configs,
    )

    assert result["data_attachments"] is not None
    assert len(result["data_attachments"]) >= 1
    assert result["data_attachments"][0]["type"] == "table"


async def _async_return(value):
    return value


# --- 事件发射测试 ---


async def test_department_events_emitted(monkeypatch):
    """Department 执行过程中正确发射 Department 级事件。"""
    events: list[str] = []
    emitter = EventEmitter()
    emitter.subscribe(DEPARTMENT_START, lambda d: events.append("start"))
    emitter.subscribe(DEPARTMENT_MEMBER_START, lambda d: events.append("member_start"))
    emitter.subscribe(DEPARTMENT_MEMBER_COMPLETED, lambda d: events.append("member_completed"))
    emitter.subscribe(DEPARTMENT_MANAGER_START, lambda d: events.append("manager_start"))
    emitter.subscribe(DEPARTMENT_COMPLETED, lambda d: events.append("completed"))

    responses = [
        AIMessageChunk(content="成员分析"),
        AIMessageChunk(content="经理总结"),
    ]
    call_idx = 0

    def make_model(_config):
        nonlocal call_idx
        m = _make_mock_model([responses[call_idx]])
        call_idx += 1
        return m

    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_model_config",
        _make_model_resolver(make_model),
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(make_model),
    )

    dept = DepartmentConfig(
        id="evt_dept",
        name="事件测试部门",
        work_mode="sequential",
        objective="测试事件",
        member_agent_ids=["agent1"],
        manager_agent_id="mgr1",
    )
    agent_configs = {
        "agent1": _make_agent_config("agent1"),
        "mgr1": _make_agent_config("mgr1", "经理"),
    }

    await execute_department(
        department=dept,
        step_id="step_evt",
        agent_configs=agent_configs,
        event_emitter=emitter,
    )

    assert "start" in events
    assert "member_start" in events
    assert "member_completed" in events
    assert "manager_start" in events
    assert "completed" in events


async def test_simplified_department_agent_events_include_step_id(monkeypatch):
    """简化路径下的 agent 级事件也要带 step_id，前端才能映射到正确节点。"""
    streaming_payloads: list[dict] = []
    completed_payloads: list[dict] = []
    emitter = EventEmitter()
    emitter.subscribe(AGENT_STREAMING_DELTA, lambda d: streaming_payloads.append(d))
    emitter.subscribe(AGENT_COMPLETED, lambda d: completed_payloads.append(d))

    async def _astream(_messages):
        yield AIMessageChunk(content="第一段")
        yield AIMessageChunk(content="第二段")

    mock_model = MagicMock()
    mock_model.bind_tools = lambda _tools: mock_model
    mock_model.astream = _astream

    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(lambda _: mock_model),
    )

    dept = DepartmentConfig(
        id="__auto_dept_agent1",
        name="auto_分析师A",
        work_mode="sequential",
        objective="测试流式事件",
        member_agent_ids=["agent1"],
        manager_agent_id=None,
    )
    agent_configs = {"agent1": _make_agent_config("agent1", "分析师A")}

    await execute_department(
        department=dept,
        step_id="step_auto",
        agent_configs=agent_configs,
        event_emitter=emitter,
    )

    assert streaming_payloads
    assert completed_payloads
    assert all(payload["step_id"] == "step_auto" for payload in streaming_payloads)
    assert all(payload["step_id"] == "step_auto" for payload in completed_payloads)


# --- 上下文注入验证 ---


async def test_sequential_upstream_only_first_member(monkeypatch):
    """验证 upstream_results 仅注入第一个成员，后续成员通过前序输出间接获取。"""
    captured_messages: list[list] = []

    async def mock_run_agent(model, tools, messages, **kwargs):
        captured_messages.append(list(messages))
        from neo_stock_team.engine.types import AgentResult

        return AgentResult(output=f"输出{len(captured_messages)}", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.sequential.run_agent", mock_run_agent)

    response = AIMessageChunk(content="经理总结")
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(lambda _: _make_mock_model([response])),
    )

    mock_model = MagicMock()
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_model_config",
        _make_model_resolver(lambda _: mock_model),
    )

    dept = DepartmentConfig(
        id="ctx_dept",
        name="上下文测试",
        work_mode="sequential",
        objective="测试上下文",
        member_agent_ids=["a1", "a2"],
        manager_agent_id="mgr",
    )
    agent_configs = {
        "a1": _make_agent_config("a1", "成员1"),
        "a2": _make_agent_config("a2", "成员2"),
        "mgr": _make_agent_config("mgr", "经理"),
    }

    upstream = {
        "prev_step": {
            "final_result": "上游分析结论",
            "data_attachments": None,
        },
    }

    await execute_department(
        department=dept,
        step_id="step_ctx",
        agent_configs=agent_configs,
        upstream_results=upstream,
    )

    # 第一个成员的消息应包含上游结果
    first_msgs = captured_messages[0]
    first_content = " ".join(str(m.content) for m in first_msgs)
    assert "上游" in first_content

    # 第二个成员的消息应包含前序成员输出，不直接包含上游
    second_msgs = captured_messages[1]
    second_content = " ".join(str(m.content) for m in second_msgs)
    assert "输出1" in second_content or "成员1" in second_content


# --- 标准路径缺少 manager 测试 ---


async def test_standard_path_missing_manager(monkeypatch):
    """标准路径（多成员）缺少 manager 时抛出 ValueError。"""
    # monkeypatch 以避免真实 LLM 调用
    response = AIMessageChunk(content="dummy")
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_model_config",
        _make_model_resolver(lambda _: _make_mock_model([response])),
    )

    dept = DepartmentConfig(
        id="bad_dept",
        name="缺少manager",
        work_mode="sequential",
        member_agent_ids=["a1", "a2"],
        manager_agent_id=None,  # 多成员但无 manager
    )
    agent_configs = {
        "a1": _make_agent_config("a1"),
        "a2": _make_agent_config("a2"),
    }

    with pytest.raises(ValueError, match="manager_agent_id"):
        await execute_department(
            department=dept,
            step_id="step_bad",
            agent_configs=agent_configs,
        )


# --- Debate Department 集成测试 ---


async def test_debate_department_standard_path(monkeypatch):
    """Debate Department 标准路径：2 成员 + judge + manager 完整执行。"""
    call_idx = 0
    # 1轮：bull开场、bear开场、judge评判、judge裁决、manager收口 = 5 次
    outputs = [
        "看多观点：基本面强劲",
        "看空观点：估值过高",
        "双方论据各有千秋",
        "最终裁决：正方整体更有说服力",
        "综合报告：经过多空辩论，结论为看多",
    ]

    async def mock_run_agent(model, tools, messages, **kwargs):
        nonlocal call_idx
        from neo_stock_team.engine.types import AgentResult

        output = outputs[call_idx] if call_idx < len(outputs) else "fallback"
        call_idx += 1
        return AgentResult(output=output, messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_run_agent)
    monkeypatch.setattr("neo_stock_team.engine.department.run_agent", mock_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = DepartmentConfig(
        id="debate_dept",
        name="辩论部门",
        work_mode="debate",
        objective="分析股价多空",
        member_agent_ids=["bull1", "bear1"],
        manager_agent_id="mgr1",
        judge_agent_id="judge1",
        debate_rounds=1,
    )
    agent_configs = {
        "bull1": _make_agent_config("bull1", "多头分析师"),
        "bear1": _make_agent_config("bear1", "空头分析师"),
        "judge1": _make_agent_config("judge1", "裁判"),
        "mgr1": _make_agent_config("mgr1", "研究经理"),
    }

    result = await execute_department(
        department=dept,
        step_id="step_debate",
        agent_configs=agent_configs,
    )

    assert result["department_id"] == "debate_dept"
    assert result["step_id"] == "step_debate"
    assert "综合报告" in result["final_result"]
    assert result["completed_at"]


async def test_debate_department_manager_receives_verdict(monkeypatch):
    """验证 debate 模式中 manager 的 prompt 包含 judge 裁决信息。"""
    captured_manager_messages: list[list] = []
    call_idx = 0
    outputs = [
        "多头观点",
        "空头观点",
        "裁判评判内容",
        "裁决结论：正方更优",
    ]

    async def mock_debate_run_agent(model, tools, messages, **kwargs):
        nonlocal call_idx
        from neo_stock_team.engine.types import AgentResult

        output = outputs[call_idx] if call_idx < len(outputs) else "fallback"
        call_idx += 1
        return AgentResult(output=output, messages=messages)

    async def mock_manager_run_agent(model, tools, messages, **kwargs):
        from neo_stock_team.engine.types import AgentResult

        captured_manager_messages.append(list(messages))
        return AgentResult(output="经理最终报告", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_debate_run_agent)
    monkeypatch.setattr("neo_stock_team.engine.department.run_agent", mock_manager_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = DepartmentConfig(
        id="debate_dept2",
        name="辩论部门2",
        work_mode="debate",
        objective="评估投资价值",
        member_agent_ids=["bull1", "bear1"],
        manager_agent_id="mgr1",
        judge_agent_id="judge1",
        debate_rounds=1,
    )
    agent_configs = {
        "bull1": _make_agent_config("bull1", "多头分析师"),
        "bear1": _make_agent_config("bear1", "空头分析师"),
        "judge1": _make_agent_config("judge1", "裁判"),
        "mgr1": _make_agent_config("mgr1", "研究经理"),
    }

    await execute_department(
        department=dept,
        step_id="step_debate2",
        agent_configs=agent_configs,
    )

    # 验证 manager 收到了 judge 裁决
    assert len(captured_manager_messages) == 1
    manager_content = " ".join(str(m.content) for m in captured_manager_messages[0])
    assert "裁决" in manager_content or "裁判" in manager_content


# ---------------------------------------------------------------------------
# M8.3 Agent 失败传播测试
# ---------------------------------------------------------------------------


async def test_sequential_member_failure_continues(monkeypatch):
    """Sequential 模式中一个成员 Agent 失败，其他成员继续，manager 正常收口（§17.3）。"""
    from neo_stock_team.engine.agent import AgentExecutionError
    from neo_stock_team.engine.types import AgentResult

    call_idx = 0
    # 成员1失败，成员2成功，manager收口成功
    async def mock_run_agent(model, tools, messages, **kwargs):
        nonlocal call_idx
        call_idx += 1
        if call_idx == 1:
            raise AgentExecutionError("LLM 调用重试耗尽（3 次）: timeout")
        return AgentResult(output=f"成员/经理输出{call_idx}", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.sequential.run_agent", mock_run_agent)
    monkeypatch.setattr("neo_stock_team.engine.department.run_agent", mock_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = DepartmentConfig(
        id="dept_partial_fail",
        name="部分失败部门",
        work_mode="sequential",
        objective="测试",
        member_agent_ids=["a1", "a2"],
        manager_agent_id="mgr",
    )
    agent_configs = {
        "a1": _make_agent_config("a1", "成员1"),
        "a2": _make_agent_config("a2", "成员2"),
        "mgr": _make_agent_config("mgr", "经理"),
    }

    # 不应抛异常：一个成员失败，Department 仍然能完成
    result = await execute_department(
        department=dept,
        step_id="step_partial",
        agent_configs=agent_configs,
    )

    assert result["department_id"] == "dept_partial_fail"
    assert result["final_result"]  # manager 仍然产出了结果


async def test_sequential_member_failure_injects_notice_to_manager(monkeypatch):
    """成员失败时，manager 的 prompt 中应包含失败通知（§17.3）。"""
    from neo_stock_team.engine.agent import AgentExecutionError
    from neo_stock_team.engine.types import AgentResult

    captured_manager_messages: list[list] = []
    call_idx = 0

    async def mock_member_run_agent(model, tools, messages, **kwargs):
        nonlocal call_idx
        call_idx += 1
        if call_idx == 1:
            raise AgentExecutionError("rate_limit timeout")
        return AgentResult(output=f"成员{call_idx}输出", messages=messages)

    async def mock_manager_run_agent(model, tools, messages, **kwargs):
        captured_manager_messages.append(list(messages))
        return AgentResult(output="经理收口", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.sequential.run_agent", mock_member_run_agent)
    monkeypatch.setattr("neo_stock_team.engine.department.run_agent", mock_manager_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.sequential.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )
    monkeypatch.setattr(
        "neo_stock_team.engine.department.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = DepartmentConfig(
        id="dept_notice",
        name="失败通知部门",
        work_mode="sequential",
        objective="测试通知",
        member_agent_ids=["a1", "a2"],
        manager_agent_id="mgr",
    )
    agent_configs = {
        "a1": _make_agent_config("a1", "成员1"),
        "a2": _make_agent_config("a2", "成员2"),
        "mgr": _make_agent_config("mgr", "经理"),
    }

    await execute_department(
        department=dept,
        step_id="step_notice",
        agent_configs=agent_configs,
    )

    # manager 的消息中应有失败通知
    assert len(captured_manager_messages) == 1
    content = " ".join(str(m.content) for m in captured_manager_messages[0])
    assert "失败" in content or "执行失败" in content
