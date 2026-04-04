import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from neo_stock_team.db.types import JSONType
from neo_stock_team.models import Base


class APITool(Base):
    __tablename__ = "api_tools"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    method: Mapped[str] = mapped_column(String(16), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    request_content_type: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="application/json",
    )
    input_params: Mapped[list[dict]] = mapped_column(JSONType, nullable=False, default=list)
    output_params: Mapped[list[dict]] = mapped_column(JSONType, nullable=False, default=list)
    examples: Mapped[list[dict]] = mapped_column(JSONType, nullable=False, default=list)
    auth_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    auth_config: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    timeout_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    is_data_source: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    data_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    last_tested_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_test_success: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    owner_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now(), onupdate=func.now()
    )
