from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from neo_stock_team.schemas.base import TimezoneResponseModel


class StepConfig(BaseModel):
    id: str
    agent: str | None = None
    department: str | None = None
    collector: str | None = None
    depends_on: list[str] = Field(default_factory=list)
    on_failure: str | None = None

    @model_validator(mode="after")
    def check_target_exclusive(self) -> "StepConfig":
        has_agent = self.agent is not None
        has_dept = self.department is not None
        has_collector = self.collector is not None
        target_count = sum((has_agent, has_dept, has_collector))
        if target_count != 1:
            msg = "step 必须且只能包含 agent、department 或 collector 其中之一"
            raise ValueError(msg)
        return self


class WorkflowCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    description: str | None = None
    collector_id: str | None = None
    steps: list[StepConfig] = Field(default_factory=list)
    topology: dict | None = None
    report_prompt: str | None = None


class WorkflowUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    description: str | None = None
    collector_id: str | None = None
    steps: list[StepConfig] | None = None
    topology: dict | None = None
    report_prompt: str | None = None


class WorkflowResponse(TimezoneResponseModel):
    id: str
    name: str
    description: str | None = None
    collector_id: str | None = None
    steps: list[StepConfig]
    topology: dict | None = None
    report_prompt: str | None = None
    owner_id: str
    created_at: datetime
    updated_at: datetime
