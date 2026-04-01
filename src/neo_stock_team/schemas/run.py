from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class WorkflowRunCreate(BaseModel):
    user_input: str = ""


class WorkflowRunResponse(BaseModel):
    id: str
    workflow_id: str
    user_id: str
    status: str
    current_step_id: str | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class WorkflowRunDetail(WorkflowRunResponse):
    config_snapshot_json: dict | None = None


class StepRunResponse(BaseModel):
    id: str
    workflow_run_id: str
    step_id: str
    department_id: str
    agent_id: str | None = None
    work_mode: str | None = None
    status: str
    current_phase: str | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None

    model_config = {"from_attributes": True}


class ResultDocResponse(BaseModel):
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

    model_config = {"from_attributes": True}
