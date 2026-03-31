"""WorkMode 注册表与基类测试。"""

from __future__ import annotations

import pytest

from neo_stock_team.engine.work_modes import get_work_mode
from neo_stock_team.engine.work_modes.base import DepartmentConfig, WorkMode
from neo_stock_team.engine.work_modes.sequential import SequentialMode


def test_get_work_mode_sequential():
    """get_work_mode("sequential") 返回 SequentialMode 实例。"""
    mode = get_work_mode("sequential")
    assert isinstance(mode, SequentialMode)
    assert isinstance(mode, WorkMode)


def test_get_work_mode_unknown():
    """未注册的 work_mode 抛出 ValueError。"""
    with pytest.raises(ValueError, match="未注册的工作模式"):
        get_work_mode("nonexistent_mode")


def test_sequential_validate_config_ok():
    """sequential 模式接受包含成员的 Department。"""
    dept = DepartmentConfig(
        id="dept1",
        name="test",
        work_mode="sequential",
        member_agent_ids=["agent1"],
    )
    mode = SequentialMode()
    mode.validate_config(dept)  # 不应抛异常


def test_sequential_validate_config_empty_members():
    """sequential 模式拒绝无成员的 Department。"""
    dept = DepartmentConfig(
        id="dept1",
        name="test",
        work_mode="sequential",
        member_agent_ids=[],
    )
    mode = SequentialMode()
    with pytest.raises(ValueError, match="至少需要 1 个成员"):
        mode.validate_config(dept)
