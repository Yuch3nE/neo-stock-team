import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from neo_stock_team.db.types import JSONType
from neo_stock_team.models import Base


class Department(Base):
    __tablename__ = "departments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    work_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="sequential")
    objective: Mapped[str | None] = mapped_column(Text, nullable=True)
    member_agent_ids: Mapped[list] = mapped_column(JSONType, nullable=False, default=list)
    manager_agent_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    judge_agent_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    debate_rounds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    owner_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now(), onupdate=func.now()
    )
