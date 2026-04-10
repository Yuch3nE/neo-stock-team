"""add report_prompt to workflows

Revision ID: b5e1f3a2c7d8
Revises: a3d7f5b2e9c1
Create Date: 2026-04-10

"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = "b5e1f3a2c7d8"
down_revision = "a3d7f5b2e9c1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("workflows", sa.Column("report_prompt", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("workflows", "report_prompt")
