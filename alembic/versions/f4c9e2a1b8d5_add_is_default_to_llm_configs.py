"""add_is_default_to_llm_configs

Revision ID: f4c9e2a1b8d5
Revises: 6a1f8e2c4b11, 7f5ef7da9c0e
Create Date: 2026-06-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f4c9e2a1b8d5'
down_revision: Union[str, Sequence[str], None] = ('6a1f8e2c4b11', '7f5ef7da9c0e')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('llm_configs', sa.Column('is_default', sa.Boolean(), nullable=False, server_default=sa.text('0')))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('llm_configs', 'is_default')
