"""DebateMode 单元测试。"""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest
from langchain_core.messages import AIMessageChunk

from neo_stock_team.engine.events import (
    DEBATE_JUDGE_EVALUATION,
    DEBATE_JUDGE_VERDICT,
    DEBATE_ROUND_START,
    DEPARTMENT_MEMBER_COMPLETED,
    DEPARTMENT_MEMBER_START,
    EventEmitter,
)
from neo_stock_team.engine.work_modes.base import AgentConfig, DepartmentConfig
from neo_stock_team.engine.work_modes.debate import DebateMode


def _make_agent_config(agent_id: str, name: str = "测试Agent") -> AgentConfig:
    return AgentConfig(
        id=agent_id,
        name=name,
        system_prompt=f"你是{name}",
    )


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


def _make_model_resolver(factory):
    async def _resolve(model_config_dict, session=None):
        return factory(model_config_dict)

    return _resolve


def _make_debate_dept(
    debate_rounds: int | None = 1,
    judge_agent_id: str | None = "judge1",
    member_agent_ids: list[str] | None = None,
) -> DepartmentConfig:
    return DepartmentConfig(
        id="debate_dept",
        name="辩论部门",
        work_mode="debate",
        objective="分析股价多空",
        member_agent_ids=member_agent_ids if member_agent_ids is not None else ["bull1", "bear1"],
        manager_agent_id="manager1",
        judge_agent_id=judge_agent_id,
        debate_rounds=debate_rounds,
    )


# --- validate_config 测试 ---


def test_debate_validate_config_ok():
    """正常 debate 配置通过校验。"""
    dept = _make_debate_dept()
    mode = DebateMode()
    mode.validate_config(dept)  # 不应抛异常


def test_debate_validate_config_no_judge():
    """缺少 judge 抛 ValueError。"""
    dept = _make_debate_dept(judge_agent_id=None)
    # judge_agent_id=None 但 DepartmentConfig 允许 None，让 validate_config 捕获
    dept.judge_agent_id = None
    mode = DebateMode()
    with pytest.raises(ValueError, match="judge_agent_id"):
        mode.validate_config(dept)


def test_debate_validate_config_insufficient_members():
    """成员不足抛 ValueError。"""
    dept = _make_debate_dept(member_agent_ids=["only_one"])
    mode = DebateMode()
    with pytest.raises(ValueError, match="至少需要 2 个成员"):
        mode.validate_config(dept)


def test_debate_validate_config_empty_members():
    """空成员列表抛 ValueError。"""
    dept = _make_debate_dept(member_agent_ids=[])
    mode = DebateMode()
    with pytest.raises(ValueError, match="至少需要 2 个成员"):
        mode.validate_config(dept)


# --- run_collaboration 测试 ---


async def test_debate_run_collaboration_basic(monkeypatch):
    """1 轮辩论完整流程：bull → bear → judge eval → judge verdict。"""
    # 4 次 agent 调用：bull开场、bear开场、judge评判、judge裁决
    call_log: list[str] = []

    async def mock_run_agent(model, tools, messages, **kwargs):
        from neo_stock_team.engine.types import AgentResult

        call_log.append(str(model._label))
        if model._label == "bull":
            return AgentResult(output="看多论点：基本面强劲", messages=messages)
        if model._label == "bear":
            return AgentResult(output="看空论点：估值过高", messages=messages)
        # judge（评判 + 裁决都走这里）
        if len([c for c in call_log if c == "judge"]) <= 1:
            return AgentResult(output="双方论据均有可取之处", messages=messages)
        return AgentResult(output="最终裁决：正方论据更强", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_run_agent)

    def make_labeled_model(label):
        m = MagicMock()
        m._label = label
        return m

    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(
            lambda cfg: make_labeled_model(
            "bull" if "bull" in str(cfg) else ("bear" if "bear" in str(cfg) else "judge")
            )
        ),
    )
    # 使用 model_config_dict 来区分 agent
    bull_cfg = AgentConfig(id="bull1", name="多头分析师", system_prompt="看多",
                           model_config_dict={"provider": "openai", "model": "bull"})
    bear_cfg = AgentConfig(id="bear1", name="空头分析师", system_prompt="看空",
                           model_config_dict={"provider": "openai", "model": "bear"})
    judge_cfg = AgentConfig(id="judge1", name="裁判", system_prompt="中立评判",
                            model_config_dict={"provider": "openai", "model": "judge"})

    dept = _make_debate_dept(debate_rounds=1)
    agent_configs = {
        "bull1": bull_cfg,
        "bear1": bear_cfg,
        "judge1": judge_cfg,
    }

    mode = DebateMode()

    result = await mode.run_collaboration(
        department=dept,
        agent_configs=agent_configs,
        upstream_results=None,
    )

    # 验证 member_outputs：bull + bear + judge
    assert len(result.member_outputs) == 3
    assert result.member_outputs[0].agent_id == "bull1"
    assert result.member_outputs[1].agent_id == "bear1"
    assert result.member_outputs[2].agent_id == "judge1"

    # 验证 extra_context 包含辩论记录和裁决
    assert result.extra_context is not None
    assert "辩论记录" in result.extra_context
    assert "裁判最终裁决" in result.extra_context

    # 4 次调用：bull开场、bear开场、judge评判、judge裁决
    assert len(call_log) == 4


async def test_debate_run_collaboration_multi_round(monkeypatch):
    """3 轮辩论验证所有轮次执行。"""
    call_count = 0

    async def mock_run_agent(model, tools, messages, **kwargs):
        nonlocal call_count
        from neo_stock_team.engine.types import AgentResult

        call_count += 1
        return AgentResult(output=f"输出{call_count}", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = _make_debate_dept(debate_rounds=3)
    agent_configs = {
        "bull1": _make_agent_config("bull1", "多头"),
        "bear1": _make_agent_config("bear1", "空头"),
        "judge1": _make_agent_config("judge1", "裁判"),
    }

    mode = DebateMode()
    result = await mode.run_collaboration(
        department=dept,
        agent_configs=agent_configs,
        upstream_results=None,
    )

    # 3 轮 × 3 次/轮 (bull + bear + judge_eval) + 1 judge_verdict = 10
    assert call_count == 10
    assert len(result.member_outputs) == 3


async def test_debate_early_termination(monkeypatch):
    """judge 输出 [TERMINATE] 时提前结束辩论。"""
    call_count = 0

    async def mock_run_agent(model, tools, messages, **kwargs):
        nonlocal call_count
        from neo_stock_team.engine.types import AgentResult

        call_count += 1
        # 第 1 轮 judge 评判（第 3 次调用）输出 [TERMINATE]
        if call_count == 3:
            return AgentResult(output="正方明显占优 [TERMINATE]", messages=messages)
        return AgentResult(output=f"输出{call_count}", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = _make_debate_dept(debate_rounds=3)
    agent_configs = {
        "bull1": _make_agent_config("bull1", "多头"),
        "bear1": _make_agent_config("bear1", "空头"),
        "judge1": _make_agent_config("judge1", "裁判"),
    }

    mode = DebateMode()
    result = await mode.run_collaboration(
        department=dept,
        agent_configs=agent_configs,
        upstream_results=None,
    )

    # 第 1 轮 3 次 + judge verdict 1 次 = 4（而非 3 轮的 10 次）
    assert call_count == 4
    assert result.extra_context is not None and "[TERMINATE]" in result.extra_context


async def test_debate_extra_context_format(monkeypatch):
    """验证 extra_context 包含完整辩论摘要和裁决。"""
    call_idx = 0
    outputs = ["看多理由", "看空理由", "评判意见", "最终裁决结论"]

    async def mock_run_agent(model, tools, messages, **kwargs):
        nonlocal call_idx
        from neo_stock_team.engine.types import AgentResult

        output = outputs[call_idx] if call_idx < len(outputs) else f"额外输出{call_idx}"
        call_idx += 1
        return AgentResult(output=output, messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = _make_debate_dept(debate_rounds=1)
    agent_configs = {
        "bull1": _make_agent_config("bull1", "多头分析师"),
        "bear1": _make_agent_config("bear1", "空头分析师"),
        "judge1": _make_agent_config("judge1", "裁判"),
    }

    mode = DebateMode()
    result = await mode.run_collaboration(
        department=dept,
        agent_configs=agent_configs,
        upstream_results=None,
    )

    ctx = result.extra_context
    assert ctx is not None
    # 含辩论记录
    assert "看多理由" in ctx
    assert "看空理由" in ctx
    assert "评判意见" in ctx
    # 含裁决
    assert "最终裁决结论" in ctx
    assert "裁判最终裁决" in ctx
    # 含正方/反方标记
    assert "正方" in ctx
    assert "反方" in ctx


async def test_debate_data_attachments_merged(monkeypatch):
    """验证所有参与者的 data_attachments 合并到结果中。"""

    async def mock_run_agent(model, tools, messages, **kwargs):
        from neo_stock_team.engine.types import AgentResult, DataAttachment

        attachment = DataAttachment(
            id=f"att_{model._call_count}",
            type="table",
            title=f"数据{model._call_count}",
            content="test_data",
        )
        model._call_count += 1
        return AgentResult(output="带附件输出", data_attachments=[attachment], messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_run_agent)

    def make_model(_):
        m = MagicMock()
        m._call_count = 0
        return m

    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(make_model),
    )

    dept = _make_debate_dept(debate_rounds=1)
    agent_configs = {
        "bull1": _make_agent_config("bull1", "多头"),
        "bear1": _make_agent_config("bear1", "空头"),
        "judge1": _make_agent_config("judge1", "裁判"),
    }

    mode = DebateMode()
    result = await mode.run_collaboration(
        department=dept,
        agent_configs=agent_configs,
        upstream_results=None,
    )

    # 4 次调用（bull + bear + judge_eval + judge_verdict），每次 1 个附件
    assert len(result.data_attachments) == 4


async def test_debate_events_emitted(monkeypatch):
    """验证 debate 事件按正确顺序发射。"""
    events: list[str] = []
    emitter = EventEmitter()
    emitter.subscribe(DEBATE_ROUND_START, lambda d: events.append(f"round_start:{d['round']}"))
    emitter.subscribe(DEPARTMENT_MEMBER_START, lambda d: events.append(f"member_start:{d['agent_id']}"))
    emitter.subscribe(DEPARTMENT_MEMBER_COMPLETED, lambda d: events.append(f"member_completed:{d['agent_id']}"))
    emitter.subscribe(DEBATE_JUDGE_EVALUATION, lambda d: events.append(f"judge_eval:{d['round']}"))
    emitter.subscribe(DEBATE_JUDGE_VERDICT, lambda d: events.append("judge_verdict"))

    async def mock_run_agent(model, tools, messages, **kwargs):
        from neo_stock_team.engine.types import AgentResult

        return AgentResult(output="mock输出", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = _make_debate_dept(debate_rounds=2)
    agent_configs = {
        "bull1": _make_agent_config("bull1", "多头"),
        "bear1": _make_agent_config("bear1", "空头"),
        "judge1": _make_agent_config("judge1", "裁判"),
    }

    mode = DebateMode()
    await mode.run_collaboration(
        department=dept,
        agent_configs=agent_configs,
        upstream_results=None,
        event_emitter=emitter,
    )

    # 验证事件顺序
    assert "round_start:1" in events
    assert "round_start:2" in events
    assert "member_start:bull1" in events
    assert "member_start:bear1" in events
    assert "member_completed:bull1" in events
    assert "member_completed:bear1" in events
    assert "judge_eval:1" in events
    assert "judge_eval:2" in events
    assert "judge_verdict" in events

    # judge_verdict 应该在最后
    assert events[-1] == "judge_verdict"


async def test_debate_default_rounds(monkeypatch):
    """未设置 debate_rounds 时使用默认值 3。"""
    call_count = 0

    async def mock_run_agent(model, tools, messages, **kwargs):
        nonlocal call_count
        from neo_stock_team.engine.types import AgentResult

        call_count += 1
        return AgentResult(output=f"输出{call_count}", messages=messages)

    monkeypatch.setattr("neo_stock_team.engine.work_modes.debate.run_agent", mock_run_agent)
    monkeypatch.setattr(
        "neo_stock_team.engine.work_modes.debate.resolve_model_config",
        _make_model_resolver(lambda _: MagicMock()),
    )

    dept = _make_debate_dept(debate_rounds=None)
    agent_configs = {
        "bull1": _make_agent_config("bull1", "多头"),
        "bear1": _make_agent_config("bear1", "空头"),
        "judge1": _make_agent_config("judge1", "裁判"),
    }

    mode = DebateMode()
    await mode.run_collaboration(
        department=dept,
        agent_configs=agent_configs,
        upstream_results=None,
    )

    # 默认 3 轮 × 3 + 1 verdict = 10
    assert call_count == 10


# --- WorkMode 注册表测试 ---


def test_get_work_mode_debate():
    """get_work_mode("debate") 返回 DebateMode 实例。"""
    from neo_stock_team.engine.work_modes import get_work_mode
    from neo_stock_team.engine.work_modes.base import WorkMode

    mode = get_work_mode("debate")
    assert isinstance(mode, DebateMode)
    assert isinstance(mode, WorkMode)
