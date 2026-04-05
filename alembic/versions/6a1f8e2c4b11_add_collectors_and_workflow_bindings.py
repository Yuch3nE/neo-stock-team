"""add collectors table and workflow bindings

Revision ID: 6a1f8e2c4b11
Revises: 3bf1cbf4d2ce
Create Date: 2026-04-06 10:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op
from neo_stock_team.db.types import JSONType

# revision identifiers, used by Alembic.
revision: str = "6a1f8e2c4b11"
down_revision: str | Sequence[str] | None = "3bf1cbf4d2ce"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "collectors",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("guidance_prompt", sa.Text(), nullable=True),
        sa.Column("model_config_json", JSONType(), nullable=True),
        sa.Column("tool_sources_json", JSONType(), nullable=True),
        sa.Column("exclusive_tool_sources_json", JSONType(), nullable=True),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_collectors_owner_id"), "collectors", ["owner_id"], unique=False)

    op.add_column("workflows", sa.Column("collector_id", sa.String(length=36), nullable=True))
    op.add_column("step_runs", sa.Column("collector_id", sa.String(length=36), nullable=True))


def downgrade() -> None:
    op.drop_column("step_runs", "collector_id")
    op.drop_column("workflows", "collector_id")
    op.drop_index(op.f("ix_collectors_owner_id"), table_name="collectors")
    op.drop_table("collectors")
