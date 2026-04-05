"""Alembic 迁移脚本回归测试。"""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa


def _load_migration_module(filename: str, module_name: str):
    """按文件路径加载迁移模块，避免依赖 alembic 目录为包。"""

    migration_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / filename
    )
    spec = importlib.util.spec_from_file_location(module_name, migration_path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


failure_reason_migration = _load_migration_module(
    "d793d68b023a_add_failure_reason_to_workflow_runs.py",
    "failure_reason_migration",
)
llm_configs_migration = _load_migration_module(
    "12666e63e855_add_llm_configs_table.py",
    "llm_configs_migration",
)
api_tools_migration = _load_migration_module(
    "8e42cf4d1f8b_add_api_tools_table.py",
    "api_tools_migration",
)
collector_migration = _load_migration_module(
    "6a1f8e2c4b11_add_collectors_and_workflow_bindings.py",
    "collector_migration",
)


def test_add_failure_reason_migration_adds_nullable_text_column(monkeypatch):
    """failure_reason 迁移应向 workflow_runs 添加可空 Text 列。"""

    captured: dict[str, object] = {}

    def fake_add_column(table_name: str, column: sa.Column) -> None:
        captured["table_name"] = table_name
        captured["column"] = column

    monkeypatch.setattr(failure_reason_migration.op, "add_column", fake_add_column)

    failure_reason_migration.upgrade()

    assert captured["table_name"] == "workflow_runs"
    column = captured["column"]
    assert isinstance(column, sa.Column)
    assert column.name == "failure_reason"
    assert isinstance(column.type, sa.Text)
    assert column.nullable is True


def test_add_llm_configs_migration_creates_expected_columns(monkeypatch):
    """llm_configs 迁移应创建包含核心字段的完整表结构。"""

    captured: dict[str, object] = {}

    def fake_create_table(table_name: str, *columns: sa.Column, **kwargs: object) -> None:
        captured["table_name"] = table_name
        captured["columns"] = columns
        captured["kwargs"] = kwargs

    def fake_create_index(index_name: str, table_name: str, columns: list[str], *, unique: bool) -> None:
        captured["index_name"] = index_name
        captured["index_table_name"] = table_name
        captured["index_columns"] = columns
        captured["index_unique"] = unique

    monkeypatch.setattr(llm_configs_migration.op, "create_table", fake_create_table)
    monkeypatch.setattr(llm_configs_migration.op, "create_index", fake_create_index)
    monkeypatch.setattr(llm_configs_migration.op, "f", lambda name: name)

    llm_configs_migration.upgrade()

    assert captured["table_name"] == "llm_configs"
    columns = captured["columns"]
    assert isinstance(columns, tuple)
    assert columns, "迁移不应创建空表"

    column_names = [col.name for col in columns if isinstance(col, sa.Column)]
    for required in [
        "id",
        "name",
        "provider",
        "model",
        "temperature",
        "max_tokens",
        "owner_id",
        "created_at",
        "updated_at",
    ]:
        assert required in column_names

    assert captured["index_table_name"] == "llm_configs"
    assert captured["index_columns"] == ["owner_id"]
    assert captured["index_unique"] is False


def test_add_api_tools_migration_creates_expected_columns(monkeypatch):
    """api_tools 迁移应创建包含核心字段的完整表结构。"""

    captured: dict[str, object] = {}

    def fake_create_table(table_name: str, *columns: sa.Column, **kwargs: object) -> None:
        captured["table_name"] = table_name
        captured["columns"] = columns
        captured["kwargs"] = kwargs

    def fake_create_index(index_name: str, table_name: str, columns: list[str], *, unique: bool) -> None:
        captured["index_name"] = index_name
        captured["index_table_name"] = table_name
        captured["index_columns"] = columns
        captured["index_unique"] = unique

    monkeypatch.setattr(api_tools_migration.op, "create_table", fake_create_table)
    monkeypatch.setattr(api_tools_migration.op, "create_index", fake_create_index)
    monkeypatch.setattr(api_tools_migration.op, "f", lambda name: name)

    api_tools_migration.upgrade()

    assert captured["table_name"] == "api_tools"
    columns = captured["columns"]
    assert isinstance(columns, tuple)
    assert columns, "迁移不应创建空表"

    column_names = [col.name for col in columns if isinstance(col, sa.Column)]
    for required in [
        "id",
        "name",
        "description",
        "method",
        "url",
        "query_params",
        "params_schema",
        "auth_type",
        "auth_config",
        "timeout_seconds",
        "is_data_source",
        "last_tested_at",
        "last_test_success",
        "is_active",
        "owner_id",
        "created_at",
        "updated_at",
    ]:
        assert required in column_names

    assert captured["index_table_name"] == "api_tools"
    assert captured["index_columns"] == ["owner_id"]
    assert captured["index_unique"] is False


def test_refactor_api_tools_migration_replaces_template_fields(monkeypatch):
    """API 工具产品化迁移应新增结构化字段并移除旧模板字段。"""

    refactor_migration = _load_migration_module(
        "3bf1cbf4d2ce_refactor_api_tools_product_fields.py",
        "refactor_api_tools_migration",
    )

    added_columns: list[sa.Column] = []
    dropped_columns: list[str] = []

    monkeypatch.setattr(
        refactor_migration.op,
        "add_column",
        lambda table_name, column: added_columns.append(column),
    )
    monkeypatch.setattr(
        refactor_migration.op,
        "drop_column",
        lambda table_name, column_name: dropped_columns.append(column_name),
    )
    monkeypatch.setattr(
        refactor_migration.op,
        "alter_column",
        lambda *args, **kwargs: None,
    )

    class FakeResult:
        def mappings(self):
            return [
                {
                    "id": "tool-1",
                    "method": "GET",
                    "url": "https://api.example.com/items/{symbol}",
                    "headers": {"trace_id": "trace-1"},
                    "query_params": {"page": 1},
                    "params_schema": {
                        "type": "object",
                        "properties": {
                            "symbol": {"type": "string", "description": "股票代码"},
                        },
                        "required": ["symbol"],
                    },
                }
            ]

    class FakeBind:
        def __init__(self):
            self.statements: list[object] = []

        def execute(self, statement):
            self.statements.append(statement)
            if len(self.statements) == 1:
                return FakeResult()
            return None

    monkeypatch.setattr(refactor_migration.op, "get_bind", lambda: FakeBind())

    refactor_migration.upgrade()

    added_names = [column.name for column in added_columns]
    for required in ["request_content_type", "input_params", "output_params", "examples"]:
        assert required in added_names

    for removed in ["headers", "query_params", "body_template", "params_schema", "response_extract"]:
        assert removed in dropped_columns


def test_add_collectors_migration_creates_table_and_binding_columns(monkeypatch):
    """Collector 迁移应创建 collectors 表，并为 workflows/step_runs 添加 collector_id。"""

    captured: dict[str, object] = {
        "tables": [],
        "indexes": [],
        "added_columns": [],
    }

    monkeypatch.setattr(
        collector_migration.op,
        "create_table",
        lambda table_name, *columns, **kwargs: captured["tables"].append((table_name, columns, kwargs)),
    )
    monkeypatch.setattr(
        collector_migration.op,
        "create_index",
        lambda index_name, table_name, columns, *, unique: captured["indexes"].append(
            (index_name, table_name, columns, unique)
        ),
    )
    monkeypatch.setattr(
        collector_migration.op,
        "add_column",
        lambda table_name, column: captured["added_columns"].append((table_name, column)),
    )
    monkeypatch.setattr(collector_migration.op, "f", lambda name: name)

    collector_migration.upgrade()

    tables = captured["tables"]
    assert tables, "应创建 collectors 表"
    table_name, columns, _ = tables[0]
    assert table_name == "collectors"
    column_names = [col.name for col in columns if isinstance(col, sa.Column)]
    for required in [
        "id",
        "name",
        "description",
        "guidance_prompt",
        "model_config_json",
        "tool_sources_json",
        "exclusive_tool_sources_json",
        "owner_id",
        "created_at",
        "updated_at",
    ]:
        assert required in column_names

    indexes = captured["indexes"]
    assert indexes == [("ix_collectors_owner_id", "collectors", ["owner_id"], False)]

    added_columns = {(table_name, column.name) for table_name, column in captured["added_columns"]}
    assert ("workflows", "collector_id") in added_columns
    assert ("step_runs", "collector_id") in added_columns
