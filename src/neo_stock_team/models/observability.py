from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from neo_stock_team.db.types import JSONType
from neo_stock_team.models import Base


class ObservabilityEvent(Base):
    __tablename__ = "observability_events"

    # SQLite: INTEGER PRIMARY KEY AUTOINCREMENT 兼作 seq
    # PG: 迁移时改为 GENERATED ALWAYS AS IDENTITY
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workflow_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("workflow_runs.id"), nullable=False, index=True
    )
    step_run_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("step_runs.id"), nullable=True)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    level: Mapped[str] = mapped_column(String(16), nullable=False, default="info")
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    payload_json: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
