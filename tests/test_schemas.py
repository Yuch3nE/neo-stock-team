import pytest

from neo_stock_team.schemas.common import APIToolSource, LocalToolSource, MCPServerSource, ModelConfig, SkillPackSource
from neo_stock_team.schemas.workflow import StepConfig


def test_model_config_defaults():
    mc = ModelConfig(provider="openai", model="gpt-4o")
    assert mc.temperature == 0.3
    assert mc.max_tokens == 4096
    assert mc.base_url is None


def test_tool_source_local():
    ts = LocalToolSource(name="search")
    assert ts.type == "local"


def test_tool_source_mcp():
    ts = MCPServerSource(uri="http://localhost:3001", tools=["get_data"])
    assert ts.type == "mcp"


def test_tool_source_skill():
    ts = SkillPackSource(skill_id="my_skill")
    assert ts.type == "skill"


def test_tool_source_api():
    ts = APIToolSource(api_tool_id="tool_1")
    assert ts.type == "api"


def test_step_config_requires_one_target():
    with pytest.raises(ValueError, match="必须且只能包含"):
        StepConfig(id="bad_step")


def test_step_config_rejects_both_targets():
    with pytest.raises(ValueError, match="必须且只能包含"):
        StepConfig(id="bad_step", agent="a", department="d")


def test_step_config_agent_ok():
    s = StepConfig(id="s1", agent="data_collector")
    assert s.agent == "data_collector"
    assert s.department is None


def test_step_config_department_ok():
    s = StepConfig(id="s2", department="research_dept")
    assert s.department == "research_dept"
    assert s.agent is None
