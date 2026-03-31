from __future__ import annotations

from neo_stock_team.engine.work_modes.base import WorkMode

WORK_MODE_REGISTRY: dict[str, type[WorkMode]] = {}


def _register_builtin_modes() -> None:
    from neo_stock_team.engine.work_modes.debate import DebateMode
    from neo_stock_team.engine.work_modes.sequential import SequentialMode

    WORK_MODE_REGISTRY["sequential"] = SequentialMode
    WORK_MODE_REGISTRY["debate"] = DebateMode


def get_work_mode(name: str) -> WorkMode:
    """根据名称获取 WorkMode 实例。未注册时抛出 ValueError。"""
    if not WORK_MODE_REGISTRY:
        _register_builtin_modes()

    cls = WORK_MODE_REGISTRY.get(name)
    if cls is None:
        msg = f"未注册的工作模式: {name!r}，可用: {list(WORK_MODE_REGISTRY.keys())}"
        raise ValueError(msg)
    return cls()
