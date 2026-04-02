"""Alembic 迁移脚本回归测试。"""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa


def _load_migration_module():
    """按文件路径加载迁移模块，避免依赖 alembic 目录为包。"""

    migration_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "d793d68b023a_add_failure_reason_to_workflow_runs.py"
    )
    spec = importlib.util.spec_from_file_location("failure_reason_migration", migration_path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


migration = _load_migration_module()


def test_add_failure_reason_migration_adds_nullable_text_column(monkeypatch):
    """failure_reason 迁移应向 workflow_runs 添加可空 Text 列。"""

    captured: dict[str, object] = {}

    def fake_add_column(table_name: str, column: sa.Column) -> None:
        captured["table_name"] = table_name
        captured["column"] = column

    monkeypatch.setattr(migration.op, "add_column", fake_add_column)

    migration.upgrade()

    assert captured["table_name"] == "workflow_runs"
    column = captured["column"]
    assert isinstance(column, sa.Column)
    assert column.name == "failure_reason"
    assert isinstance(column.type, sa.Text)
    assert column.nullable is True
