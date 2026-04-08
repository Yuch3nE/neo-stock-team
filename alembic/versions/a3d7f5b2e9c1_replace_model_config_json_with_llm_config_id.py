"""replace_model_config_json_with_llm_config_id_in_agents_and_collectors

Revision ID: a3d7f5b2e9c1
Revises: f4c9e2a1b8d5
Create Date: 2026-06-01 01:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a3d7f5b2e9c1'
down_revision: Union[str, Sequence[str], None] = 'f4c9e2a1b8d5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Replace model_config_json JSON column with llm_config_id FK column."""
    bind = op.get_bind()

    # --- agents ---
    with op.batch_alter_table("agents") as batch_op:
        batch_op.add_column(sa.Column("llm_config_id", sa.String(36), nullable=True))

    # Migrate data: extract llm_config_id from JSON
    bind.execute(sa.text(
        "UPDATE agents SET llm_config_id = json_extract(model_config_json, '$.llm_config_id') "
        "WHERE model_config_json IS NOT NULL"
    ))

    with op.batch_alter_table("agents") as batch_op:
        batch_op.drop_column("model_config_json")

    # --- collectors ---
    with op.batch_alter_table("collectors") as batch_op:
        batch_op.add_column(sa.Column("llm_config_id", sa.String(36), nullable=True))

    bind.execute(sa.text(
        "UPDATE collectors SET llm_config_id = json_extract(model_config_json, '$.llm_config_id') "
        "WHERE model_config_json IS NOT NULL"
    ))

    with op.batch_alter_table("collectors") as batch_op:
        batch_op.drop_column("model_config_json")


def downgrade() -> None:
    """Restore model_config_json JSON column from llm_config_id FK column."""
    bind = op.get_bind()

    # --- collectors ---
    with op.batch_alter_table("collectors") as batch_op:
        batch_op.add_column(sa.Column("model_config_json", sa.JSON(), nullable=True))

    bind.execute(sa.text(
        "UPDATE collectors SET model_config_json = json_object('llm_config_id', llm_config_id) "
        "WHERE llm_config_id IS NOT NULL"
    ))

    with op.batch_alter_table("collectors") as batch_op:
        batch_op.drop_column("llm_config_id")

    # --- agents ---
    with op.batch_alter_table("agents") as batch_op:
        batch_op.add_column(sa.Column("model_config_json", sa.JSON(), nullable=True))

    bind.execute(sa.text(
        "UPDATE agents SET model_config_json = json_object('llm_config_id', llm_config_id) "
        "WHERE llm_config_id IS NOT NULL"
    ))

    with op.batch_alter_table("agents") as batch_op:
        batch_op.drop_column("llm_config_id")
