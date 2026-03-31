from datetime import datetime

from pydantic import BaseModel, Field


class DepartmentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    work_mode: str = "sequential"
    objective: str | None = None
    member_agent_ids: list[str] = Field(default_factory=list)
    manager_agent_id: str | None = None
    judge_agent_id: str | None = None
    debate_rounds: int | None = None


class DepartmentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    work_mode: str | None = None
    objective: str | None = None
    member_agent_ids: list[str] | None = None
    manager_agent_id: str | None = None
    judge_agent_id: str | None = None
    debate_rounds: int | None = None


class DepartmentResponse(BaseModel):
    id: str
    name: str
    work_mode: str
    objective: str | None = None
    member_agent_ids: list[str]
    manager_agent_id: str | None = None
    judge_agent_id: str | None = None
    debate_rounds: int | None = None
    owner_id: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
