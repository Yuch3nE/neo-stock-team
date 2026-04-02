from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from neo_stock_team.schemas.base import TimezoneResponseModel


class StepConfig(BaseModel):
    id: str
    agent: str | None = None
    department: str | None = None
    depends_on: list[str] = Field(default_factory=list)
    on_failure: str | None = None

    @model_validator(mode="after")
    def check_target_exclusive(self) -> "StepConfig":
        has_agent = self.agent is not None
        has_dept = self.department is not None
        if has_agent == has_dept:
            msg = "step 必须且只能包含 agent 或 department 其中之一"
            raise ValueError(msg)
        return self


class WorkflowCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    description: str | None = None
    steps: list[StepConfig] = Field(default_factory=list)
    topology: dict | None = None


class WorkflowUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    description: str | None = None
    steps: list[StepConfig] | None = None
    topology: dict | None = None


class WorkflowResponse(TimezoneResponseModel):
    id: str
    name: str
    description: str | None = None
    steps: list[StepConfig]
    topology: dict | None = None
    owner_id: str
    created_at: datetime
    updated_at: datetime
