import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from neo_stock_team.models import Base


class ResultDoc(Base):
    __tablename__ = "result_docs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    workflow_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("workflow_runs.id"), nullable=False, index=True
    )
    step_run_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("step_runs.id"), nullable=True)
    source_type: Mapped[str] = mapped_column(String(16), nullable=False)  # "department" | "agent"
    source_id: Mapped[str] = mapped_column(String(64), nullable=False)
    doc_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # "final_result" | "agent_output" | "data_attachment"
    title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
