// ============================================================
// 与后端 Pydantic schemas 1:1 对应的 TypeScript 类型定义
// ============================================================

// ---------------------- Common ----------------------

export interface ModelConfig {
  llm_config_id?: string | null;
  provider?: string;
  model?: string;
  temperature?: number;
  max_tokens?: number;
  base_url?: string | null;
  api_key_env?: string | null;
}

export interface LocalToolSource {
  type: "local";
  name: string;
}

export interface MCPServerSource {
  type: "mcp";
  mcp_server_id?: string;
  uri?: string;
  tools?: string[] | null;
}

export interface SkillPackSource {
  type: "skill";
  skill_id: string;
}

export interface APIToolSource {
  type: "api";
  api_tool_id: string;
}

export type ToolSource = LocalToolSource | MCPServerSource | APIToolSource | SkillPackSource;

export type APIToolMethod = "GET" | "POST" | "PUT" | "DELETE";
export type APIToolAuthType = "none" | "bearer" | "api_key" | "basic";
export type APIToolDataType = "table" | "text" | "list" | "json";
export type APIToolValueType = "string" | "number" | "integer" | "boolean" | "object" | "array";
export type APIToolParamLocation = "path" | "query" | "body" | "header";
export type APIToolFillMode = "llm";
export type APIToolRequestContentType = "application/json";

export interface MCPDiscoveredTool {
  name: string;
  description?: string | null;
  input_schema?: Record<string, unknown> | null;
}

export interface MCPServerCreate {
  name: string;
  description?: string;
  transport_type: "sse" | "streamable_http" | "stdio";
  uri?: string;
  command?: string;
  args?: string[];
  headers?: Record<string, string>;
  env?: Record<string, string>;
  is_active?: boolean;
}

export interface MCPServerUpdate {
  name?: string;
  description?: string;
  transport_type?: "sse" | "streamable_http" | "stdio";
  uri?: string;
  command?: string;
  args?: string[];
  headers?: Record<string, string>;
  env?: Record<string, string>;
  is_active?: boolean;
}

export interface MCPServerResponse {
  id: string;
  name: string;
  description: string | null;
  transport_type: "sse" | "streamable_http" | "stdio";
  uri: string | null;
  command: string | null;
  args: string[] | null;
  discovered_tools: MCPDiscoveredTool[] | null;
  last_tested_at: string | null;
  last_test_success: boolean | null;
  has_headers: boolean;
  has_env: boolean;
  is_active: boolean;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface MCPServerTestResult {
  success: boolean;
  tools: MCPDiscoveredTool[];
  error_message: string | null;
}

export interface MCPToolInvokeRequest {
  args: Record<string, unknown>;
}

export interface MCPToolInvokeResult {
  success: boolean;
  duration_ms: number;
  result: unknown;
  error_message: string | null;
}

export interface APIToolInputParam {
  name: string;
  description?: string | null;
  type: APIToolValueType;
  location: APIToolParamLocation;
  required: boolean;
  fill_mode: APIToolFillMode;
}

export interface APIToolOutputParam {
  name: string;
  description?: string | null;
  type: APIToolValueType;
  children: APIToolOutputParam[];
}

export interface APIToolExample {
  query: string;
  input_param: string;
  value: string;
}

export interface APIToolCreate {
  name: string;
  description: string;
  method: APIToolMethod;
  url: string;
  request_content_type?: APIToolRequestContentType;
  input_params?: APIToolInputParam[];
  output_params?: APIToolOutputParam[];
  examples?: APIToolExample[];
  auth_type?: APIToolAuthType;
  auth_config?: Record<string, unknown> | null;
  timeout_seconds?: number;
  is_data_source?: boolean;
  data_type?: APIToolDataType | null;
  is_active?: boolean;
}

export interface APIToolUpdate {
  name?: string;
  description?: string;
  method?: APIToolMethod;
  url?: string;
  request_content_type?: APIToolRequestContentType;
  input_params?: APIToolInputParam[];
  output_params?: APIToolOutputParam[];
  examples?: APIToolExample[];
  auth_type?: APIToolAuthType;
  auth_config?: Record<string, unknown> | null;
  timeout_seconds?: number;
  is_data_source?: boolean;
  data_type?: APIToolDataType | null;
  is_active?: boolean;
}

export interface APIToolResponse {
  id: string;
  name: string;
  description: string;
  method: APIToolMethod;
  url: string;
  request_content_type: APIToolRequestContentType;
  input_params: APIToolInputParam[];
  output_params: APIToolOutputParam[];
  examples: APIToolExample[];
  auth_type: APIToolAuthType;
  auth_config: Record<string, unknown> | null;
  timeout_seconds: number;
  is_data_source: boolean;
  data_type: APIToolDataType | null;
  last_tested_at: string | null;
  last_test_success: boolean | null;
  is_active: boolean;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface APIToolTestRequest {
  args: Record<string, unknown>;
}

export interface APIToolDraftTestRequest {
  tool: APIToolCreate;
  args: Record<string, unknown>;
}

export interface APIToolTestResult {
  success: boolean;
  status_code: number | null;
  latency_ms: number | null;
  request_url: string | null;
  request_headers: Record<string, string> | null;
  request_query_params: Record<string, unknown> | null;
  request_body: unknown;
  response_raw: string | null;
  response_extracted: unknown;
  error_message: string | null;
}

// ---------------------- Auth ----------------------

export interface UserCreate {
  username: string;
  password: string;
  email?: string;
}

export interface UserLogin {
  username: string;
  password: string;
}

export interface UserResponse {
  id: string;
  username: string;
  email: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

// ---------------------- Agent ----------------------

export interface AgentCreate {
  name: string;
  role_description?: string;
  system_prompt?: string;
  guidance_prompt?: string;
  llm_config_id?: string | null;
  tool_sources_json?: ToolSource[];
}

export interface AgentUpdate {
  name?: string;
  role_description?: string;
  system_prompt?: string;
  guidance_prompt?: string;
  llm_config_id?: string | null;
  tool_sources_json?: ToolSource[];
}

export interface AgentResponse {
  id: string;
  name: string;
  role_description: string | null;
  system_prompt: string;
  guidance_prompt: string | null;
  llm_config_id: string | null;
  tool_sources_json: ToolSource[] | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface GuidanceCopilotMessage {
  role: "user" | "assistant";
  content: string;
}

export interface GuidanceCopilotAgentContext {
  name: string;
  role_description?: string;
  system_prompt?: string;
  guidance_prompt?: string;
}

export interface GuidanceCopilotRequest {
  copilot_llm_config_id: string;
  agent_context: GuidanceCopilotAgentContext;
  messages: GuidanceCopilotMessage[];
  mode?: "chat" | "refine" | "summarize_to_draft";
}

export type GuidanceCopilotStreamEventType = "assistant.delta" | "assistant.completed" | "draft.ready" | "completed" | "error";

export interface GuidanceCopilotStreamEvent {
  event_type: GuidanceCopilotStreamEventType;
  data: Record<string, unknown>;
}

// ---------------------- Department ----------------------

export interface DepartmentCreate {
  name: string;
  work_mode?: string;
  objective?: string;
  member_agent_ids?: string[];
  manager_agent_id?: string;
  judge_agent_id?: string;
  debate_rounds?: number;
}

export interface DepartmentUpdate {
  name?: string;
  work_mode?: string;
  objective?: string;
  member_agent_ids?: string[];
  manager_agent_id?: string;
  judge_agent_id?: string;
  debate_rounds?: number;
}

export interface DepartmentResponse {
  id: string;
  name: string;
  work_mode: string;
  objective: string | null;
  member_agent_ids: string[];
  manager_agent_id: string | null;
  judge_agent_id: string | null;
  debate_rounds: number | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

// ---------------------- Collector ----------------------

export interface CollectorCreate {
  name: string;
  description?: string;
  guidance_prompt?: string;
  llm_config_id?: string | null;
  tool_sources_json?: ToolSource[];
  exclusive_tool_sources_json?: ToolSource[];
}

export interface CollectorUpdate {
  name?: string;
  description?: string;
  guidance_prompt?: string;
  llm_config_id?: string | null;
  tool_sources_json?: ToolSource[];
  exclusive_tool_sources_json?: ToolSource[];
}

export interface CollectorResponse {
  id: string;
  name: string;
  description: string | null;
  guidance_prompt: string | null;
  llm_config_id: string | null;
  tool_sources_json: ToolSource[] | null;
  exclusive_tool_sources_json: ToolSource[] | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

// ---------------------- Workflow ----------------------

export interface StepConfig {
  id: string;
  agent?: string;
  department?: string;
  depends_on: string[];
  on_failure?: string;
}

export interface WorkflowCreate {
  name: string;
  description?: string;
  collector_id?: string;
  steps?: StepConfig[];
  topology?: Record<string, unknown>;
  report_prompt?: string;
}

export interface WorkflowUpdate {
  name?: string;
  description?: string;
  collector_id?: string;
  steps?: StepConfig[];
  topology?: Record<string, unknown>;
  report_prompt?: string;
}

export interface WorkflowResponse {
  id: string;
  name: string;
  description: string | null;
  collector_id: string | null;
  steps: StepConfig[];
  topology: Record<string, unknown> | null;
  report_prompt: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface WorkflowTopology {
  steps: Record<string, unknown>;
  dependencies: Record<string, string[]>;
}

// ---------------------- Run ----------------------

export interface WorkflowRunCreate {
  user_input?: string;
}

export interface WorkflowRunResponse {
  id: string;
  workflow_id: string;
  user_id: string;
  user_input: string | null;
  status: "pending" | "running" | "completed" | "failed" | "cancelled" | "interrupted";
  current_step_id: string | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export interface WorkflowRunDetail extends WorkflowRunResponse {
  config_snapshot_json: Record<string, unknown> | null;
  failure_reason?: string | null;
}

export interface StepRunResponse {
  id: string;
  workflow_run_id: string;
  step_id: string;
  department_id: string;
  agent_id: string | null;
  collector_id?: string | null;
  work_mode: string | null;
  status: string;
  current_phase: string | null;
  started_at: string | null;
  ended_at: string | null;
}

export interface ResultDocResponse {
  id: string;
  workflow_run_id: string;
  step_run_id: string | null;
  source_type: string;
  source_id: string;
  doc_type: string;
  title: string | null;
  summary: string | null;
  content: string;
  created_at: string;
}

// ---------------------- SSE Events ----------------------

export type SSEEventType =
  | "agent.llm_start"
  | "agent.streaming_delta"
  | "agent.llm_end"
  | "agent.tool_calling"
  | "agent.tool_result"
  | "agent.completed"
  | "department.start"
  | "department.member_start"
  | "department.member_completed"
  | "department.manager_start"
  | "department.completed"
  | "debate.round_start"
  | "debate.judge_evaluation"
  | "debate.judge_verdict";

export interface SSEEvent {
  seq: number;
  event_type: SSEEventType | string;
  data: Record<string, unknown>;
  /** 前端接收时间戳（毫秒） */
  receivedAt?: number;
}

// ---------------------- API Error ----------------------

export interface APIError {
  detail: string | Record<string, unknown>;
}

// ---------------------- LLM Config ----------------------

export interface ReasoningConfig {
  enabled: boolean;
  effort?: "low" | "medium" | "high"; // OpenAI / LiteLLM
  budget_tokens?: number; // Anthropic / Gemini
}

export interface LLMConfigCreate {
  name: string;
  provider: string;
  model: string;
  base_url?: string | null;
  api_key?: string | null;
  temperature?: number;
  max_tokens?: number;
  extra_params?: Record<string, unknown> | null; // 对应 extra_body，透传给 LLM 请求
  reasoning?: ReasoningConfig | null;
  is_active?: boolean;
}

export interface LLMConfigUpdate {
  name?: string;
  provider?: string;
  model?: string;
  base_url?: string | null;
  api_key?: string | null;
  temperature?: number;
  max_tokens?: number;
  extra_params?: Record<string, unknown> | null;
  reasoning?: ReasoningConfig | null;
  is_active?: boolean;
}

export interface LLMConfigResponse {
  id: string;
  name: string;
  provider: string;
  model: string;
  base_url: string | null;
  api_key_masked: string | null;
  temperature: number;
  max_tokens: number;
  extra_params: Record<string, unknown> | null;
  reasoning: ReasoningConfig | null;
  is_active: boolean;
  is_default: boolean;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface LLMTestRequest {
  prompt?: string;
}

export interface LLMTestResult {
  success: boolean;
  latency_ms: number | null;
  model_response: string | null;
  error_type: string | null;
  error_message: string | null;
}
