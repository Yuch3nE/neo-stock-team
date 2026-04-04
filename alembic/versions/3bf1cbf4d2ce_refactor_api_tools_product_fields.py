"""refactor api_tools to product fields

Revision ID: 3bf1cbf4d2ce
Revises: 8e42cf4d1f8b
Create Date: 2026-04-04 12:00:00.000000
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa

from alembic import op
from neo_stock_team.db.types import JSONType

# revision identifiers, used by Alembic.
revision: str = "3bf1cbf4d2ce"
down_revision: str | Sequence[str] | None = "8e42cf4d1f8b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PLACEHOLDER_PATTERN = re.compile(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}")


def _value_type(value: Any) -> str:
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int) and not isinstance(value, bool):
        return "integer"
    if isinstance(value, float):
        return "number"
    if isinstance(value, list):
        return "array"
    if isinstance(value, dict):
        return "object"
    return "string"


def _build_input_params(row: dict[str, Any]) -> list[dict[str, Any]]:
    params_schema = row.get("params_schema") or {}
    properties = params_schema.get("properties") or {}
    required = set(params_schema.get("required") or [])
    placeholders = set(_PLACEHOLDER_PATTERN.findall(row.get("url") or ""))
    method = row.get("method") or "GET"
    default_location = "query" if method in {"GET", "DELETE"} else "body"
    input_params: list[dict[str, Any]] = []

    for name, schema in properties.items():
        schema_dict = schema if isinstance(schema, dict) else {}
        location = "path" if name in placeholders else default_location
        input_params.append(
            {
                "name": name,
                "description": schema_dict.get("description"),
                "type": schema_dict.get("type") or "string",
                "location": location,
                "required": name in required,
                "fill_mode": "llm",
            }
        )

    for name, value in (row.get("query_params") or {}).items():
        if any(item["name"] == name for item in input_params):
            continue
        input_params.append(
            {
                "name": name,
                "description": "从历史 query_params 迁移",
                "type": _value_type(value),
                "location": "query",
                "required": False,
                "fill_mode": "llm",
            }
        )

    for name, value in (row.get("headers") or {}).items():
        if not re.match(r"^[a-zA-Z_][a-zA-Z0-9_]*$", str(name)):
            continue
        if any(item["name"] == name for item in input_params):
            continue
        input_params.append(
            {
                "name": name,
                "description": "从历史 headers 迁移",
                "type": _value_type(value),
                "location": "header",
                "required": False,
                "fill_mode": "llm",
            }
        )

    return input_params


def upgrade() -> None:
    op.add_column(
        "api_tools",
        sa.Column(
            "request_content_type",
            sa.String(length=64),
            nullable=False,
            server_default="application/json",
        ),
    )
    op.add_column(
        "api_tools",
        sa.Column("input_params", JSONType(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "api_tools",
        sa.Column("output_params", JSONType(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "api_tools",
        sa.Column("examples", JSONType(), nullable=False, server_default="[]"),
    )

    bind = op.get_bind()
    table = sa.table(
        "api_tools",
        sa.column("id", sa.String),
        sa.column("method", sa.String),
        sa.column("url", sa.Text),
        sa.column("headers", JSONType()),
        sa.column("query_params", JSONType()),
        sa.column("params_schema", JSONType()),
    )
    rows = bind.execute(
        sa.select(
            table.c.id,
            table.c.method,
            table.c.url,
            table.c.headers,
            table.c.query_params,
            table.c.params_schema,
        )
    ).mappings()
    for row in rows:
        bind.execute(
            sa.update(table)
            .where(table.c.id == row["id"])
            .values(
                request_content_type="application/json",
                input_params=_build_input_params(dict(row)),
                output_params=[],
                examples=[],
            )
        )

    op.alter_column("api_tools", "request_content_type", server_default=None)
    op.alter_column("api_tools", "input_params", server_default=None)
    op.alter_column("api_tools", "output_params", server_default=None)
    op.alter_column("api_tools", "examples", server_default=None)

    op.drop_column("api_tools", "headers")
    op.drop_column("api_tools", "query_params")
    op.drop_column("api_tools", "body_template")
    op.drop_column("api_tools", "params_schema")
    op.drop_column("api_tools", "response_extract")


def downgrade() -> None:
    op.add_column("api_tools", sa.Column("response_extract", sa.Text(), nullable=True))
    op.add_column("api_tools", sa.Column("params_schema", JSONType(), nullable=False, server_default="{}"))
    op.add_column("api_tools", sa.Column("body_template", sa.Text(), nullable=True))
    op.add_column("api_tools", sa.Column("query_params", JSONType(), nullable=True))
    op.add_column("api_tools", sa.Column("headers", JSONType(), nullable=True))
    op.drop_column("api_tools", "examples")
    op.drop_column("api_tools", "output_params")
    op.drop_column("api_tools", "input_params")
    op.drop_column("api_tools", "request_content_type")
