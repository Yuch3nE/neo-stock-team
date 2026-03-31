from datetime import datetime

from pydantic import BaseModel, Field

# --- Agent ---


class AgentCreate(BaseModel):
    name: str = Field(..., max_length=100)
    role_description: str = ""
    system_prompt: str = ""
    guidance_prompt: str = ""
    model_config_json: dict | None = None
    tools_json: list[str] | None = None


class AgentUpdate(BaseModel):
    name: str | None = Field(None, max_length=100)
    role_description: str | None = None
    system_prompt: str | None = None
    guidance_prompt: str | None = None
    model_config_json: dict | None = None
    tools_json: list[str] | None = None


class AgentResponse(BaseModel):
    id: str
    name: str
    role_description: str
    system_prompt: str
    guidance_prompt: str
    model_config_json: dict | None
    tools_json: list | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# --- Department ---


class DepartmentCreate(BaseModel):
    name: str = Field(..., max_length=100)
    work_mode: str = "sequential"
    member_agent_ids: list[str]
    manager_agent_id: str | None = None
    judge_agent_id: str | None = None
    objective: str = ""
    config_json: dict | None = None


class DepartmentUpdate(BaseModel):
    name: str | None = Field(None, max_length=100)
    work_mode: str | None = None
    member_agent_ids: list[str] | None = None
    manager_agent_id: str | None = None
    judge_agent_id: str | None = None
    objective: str | None = None
    config_json: dict | None = None


class DepartmentResponse(BaseModel):
    id: str
    name: str
    work_mode: str
    member_agent_ids: list
    manager_agent_id: str | None
    judge_agent_id: str | None
    objective: str
    config_json: dict | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# --- Workflow ---


class WorkflowStepConfig(BaseModel):
    id: str
    uses: str
    depends_on: list[str] = []
    on_failure: str = "fail_workflow"


class WorkflowCreate(BaseModel):
    name: str = Field(..., max_length=100)
    description: str = ""
    steps: list[WorkflowStepConfig]


class WorkflowUpdate(BaseModel):
    name: str | None = Field(None, max_length=100)
    description: str | None = None
    steps: list[WorkflowStepConfig] | None = None


class TopologyResponse(BaseModel):
    steps: list[str]
    dependencies: dict[str, list[str]]


class WorkflowResponse(BaseModel):
    id: str
    name: str
    description: str
    steps_json: list
    topology_json: dict
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# --- WorkflowRun ---


class WorkflowRunResponse(BaseModel):
    id: str
    thread_id: str
    workflow_id: str
    status: str
    current_step_id: str | None
    started_at: datetime | None
    ended_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


# --- StepRun ---


class StepRunResponse(BaseModel):
    id: str
    workflow_run_id: str
    step_id: str
    department_id: str
    work_mode: str
    status: str
    current_phase: str | None
    started_at: datetime | None
    ended_at: datetime | None

    model_config = {"from_attributes": True}


# --- ResultDoc ---


class ResultDocResponse(BaseModel):
    id: str
    owner_type: str
    owner_id: str
    doc_type: str
    title: str
    summary: str
    content: str
    created_at: datetime

    model_config = {"from_attributes": True}
