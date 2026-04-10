from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel

from neo_stock_team.schemas.base import TimezoneResponseModel


class WorkflowRunCreate(BaseModel):
    user_input: str = ""


class WorkflowRunResponse(TimezoneResponseModel):
    id: str
    workflow_id: str
    user_id: str
    user_input: str | None = None
    status: str
    current_step_id: str | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None
    created_at: datetime

class WorkflowRunDetail(WorkflowRunResponse):
    config_snapshot_json: dict | None = None


class StepRunResponse(TimezoneResponseModel):
    id: str
    workflow_run_id: str
    step_id: str
    department_id: str
    agent_id: str | None = None
    collector_id: str | None = None
    work_mode: str | None = None
    status: str
    current_phase: str | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None

class ResultDocResponse(TimezoneResponseModel):
    id: str
    workflow_run_id: str
    step_run_id: str | None = None
    source_type: str
    source_id: str
    doc_type: str
    title: str | None = None
    summary: str | None = None
    content: str
    created_at: datetime
