"""add api_tools table

Revision ID: 8e42cf4d1f8b
Revises: 1c5b2d4e9f8a
Create Date: 2026-04-04 00:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from neo_stock_team.db.types import JSONType

# revision identifiers, used by Alembic.
revision: str = "8e42cf4d1f8b"
down_revision: str | Sequence[str] | None = "1c5b2d4e9f8a"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "api_tools",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("method", sa.String(length=16), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("headers", JSONType(), nullable=True),
        sa.Column("query_params", JSONType(), nullable=True),
        sa.Column("body_template", sa.Text(), nullable=True),
        sa.Column("params_schema", JSONType(), nullable=False),
        sa.Column("response_extract", sa.Text(), nullable=True),
        sa.Column("auth_type", sa.String(length=32), nullable=True),
        sa.Column("auth_config", JSONType(), nullable=True),
        sa.Column("timeout_seconds", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("is_data_source", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("data_type", sa.String(length=32), nullable=True),
        sa.Column("last_tested_at", sa.DateTime(), nullable=True),
        sa.Column("last_test_success", sa.Boolean(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_api_tools_owner_id"), "api_tools", ["owner_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_api_tools_owner_id"), table_name="api_tools")
    op.drop_table("api_tools")
