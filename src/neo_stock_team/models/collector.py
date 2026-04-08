import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from neo_stock_team.db.types import JSONType
from neo_stock_team.models import Base


class Collector(Base):
    __tablename__ = "collectors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    guidance_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    llm_config_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("llm_configs.id"), nullable=True)
    tool_sources_json: Mapped[list | None] = mapped_column(JSONType, nullable=True)
    exclusive_tool_sources_json: Mapped[list | None] = mapped_column(JSONType, nullable=True)
    owner_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now(), onupdate=func.now()
    )
