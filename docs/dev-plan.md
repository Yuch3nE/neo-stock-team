# Neo Stock Team 开发计划

| 属性 | 值 |
|------|-----|
| **日期** | 2026-04-05 |
| **版本** | v2.2（补充 Workflow Collector 一期增强规划） |
| **配套文档** | [设计文档](design.md) · [技术栈](tech-stack.md) |

---

## 目录

- [Neo Stock Team 开发计划](#neo-stock-team-开发计划)
  - [目录](#目录)
  - [1. 里程碑总览](#1-里程碑总览)
    - [一期](#一期)
    - [一期增强](#一期增强)
    - [二期](#二期)
  - [2. 依赖关系图](#2-依赖关系图)
  - [M0 项目骨架](#m0-项目骨架)
    - [任务列表](#任务列表)
    - [交付标准](#交付标准)
  - [M1 核心数据模型与数据库](#m1-核心数据模型与数据库)
    - [任务列表](#任务列表-1)
    - [交付标准](#交付标准-1)
  - [M2 单 Agent 执行](#m2-单-agent-执行)
    - [任务列表](#任务列表-2)
    - [交付标准](#交付标准-2)
  - [M3 Department sequential 模式](#m3-department-sequential-模式)
    - [任务列表](#任务列表-3)
    - [交付标准](#交付标准-3)
  - [M4 Department debate 模式](#m4-department-debate-模式)
    - [任务列表](#任务列表-4)
    - [交付标准](#交付标准-4)
  - [M5 Workflow DAG 引擎](#m5-workflow-dag-引擎)
    - [任务列表](#任务列表-5)
    - [交付标准](#交付标准-5)
  - [M6 API 层与 SSE 流式输出](#m6-api-层与-sse-流式输出)
    - [任务列表](#任务列表-6)
    - [交付标准](#交付标准-6)
  - [M7 可观测性与结果留档](#m7-可观测性与结果留档)
    - [任务列表](#任务列表-7)
    - [交付标准](#交付标准-7)
  - [M8 错误处理与重试](#m8-错误处理与重试)
    - [任务列表](#任务列表-8)
    - [交付标准](#交付标准-8)
  - [M9 前端核心页面](#m9-前端核心页面)
    - [任务列表](#任务列表-9)
    - [交付标准](#交付标准-9)
  - [M10 集成测试与端到端验证](#m10-集成测试与端到端验证)
    - [任务列表](#任务列表-10)
    - [交付标准](#交付标准-10)
  - [一期增强路线图](#一期增强路线图)
    - [M21 Workflow Collector（一期增强）](#m21-workflow-collector一期增强)
  - [二期路线图](#二期路线图)
    - [M11 Department LangGraph 子图迁移](#m11-department-langgraph-子图迁移)
    - [M12 扩展工作模式](#m12-扩展工作模式)
    - [M13 Semantic Memory](#m13-semantic-memory)
    - [M14 Redis 集成](#m14-redis-集成)
    - [M15 Agent 级可观测性](#m15-agent-级可观测性)
    - [M16 前端二期](#m16-前端二期)
    - [M17 Model 管理](#m17-model-管理)
    - [M18 MCP 管理](#m18-mcp-管理)
    - [M19 Tools（API 工具）管理](#m19-toolsapi-工具管理)
    - [M20 Agent Guidance Copilot](#m20-agent-guidance-copilot)
  - [验收标准](#验收标准)
    - [一期完成标准](#一期完成标准)
    - [一期增强完成标准](#一期增强完成标准)
    - [二期完成标准](#二期完成标准)

---

## 1. 里程碑总览

### 一期

| 里程碑 | 名称 | 状态 | 前置依赖 | 核心交付 |
|--------|------|------|---------|---------|
| **M0** | 项目骨架 | ✅ 已完成 | — | pyproject.toml、目录结构、配置管理、DB 类型适配、开发环境 |
| **M1** | 核心数据模型与数据库 | ✅ 已完成 | M0 | SQLAlchemy 模型（JSONType）、Alembic 迁移、Pydantic schema、YAML import/export |
| **M2** | 单 Agent 执行 | ✅ 已完成 | M1 | LLM Provider 注册表、自实现 ReAct 循环、MCP 工具适配、流式输出、上下文压缩 |
| **M3** | Department sequential 模式 | ✅ 已完成 | M2 | sequential WorkMode、manager 收口、final_result 生成 |
| **M4** | Department debate 模式 | ✅ 已完成 | M3 | debate WorkMode、judge 裁决、攻防循环 |
| **M5** | Workflow DAG 引擎 | ✅ 已完成 | M3 | LangGraph StateGraph、DAG 调度、并行执行、结果流转 |
| **M6** | API 层与 SSE 流式输出 | ✅ 已完成 | M5 | FastAPI REST + SSE、CRUD API、流式端点 |
| **M7** | 可观测性与结果留档 | ✅ 已完成 | M6 | workflow_runs、step_runs、result_docs、observability_events 四张表写入 |
| **M8** | 错误处理与重试 | ✅ 已完成 | M5 | 五层错误策略、on_failure 配置、失败占位包 |
| **M9** | 前端核心页面 | ✅ 已完成 | M6 | Next.js 项目、Agent/Department/Workflow CRUD、运行页 |
| **M10** | 集成测试与端到端验证 | ✅ 已完成 | M7, M8, M9 | E2E 测试、示例 Workflow YAML、并行 DAG 测试 |

### 一期增强

| 里程碑 | 名称 | 状态 | 前置依赖 | 核心交付 |
|--------|------|------|---------|---------|
| **M21** | Workflow Collector（一期增强） | ✅ 已完成 | M10 | Collector 资源 CRUD、Workflow 可选挂载、隐藏首节点执行、exclusive\_tool\_sources 子集校验 |

### 二期

| 里程碑 | 名称 | 状态 | 前置依赖 |
|--------|------|------|---------|
| **M11** | Department LangGraph 子图迁移 | ⏳ 计划中 | M10 |
| **M12** | 扩展工作模式 | ⏳ 计划中 | M11 |
| **M13** | Semantic Memory | ⏳ 计划中 | M10 |
| **M14** | Redis 集成 | ⏳ 计划中 | M10 |
| **M15** | Agent 级可观测性 | ⏳ 计划中 | M14 |
| **M16** | 前端二期 | ⏳ 计划中 | M15 |
| **M17** | Model 管理 | ✅ 已完成 | M10 |
| **M18** | MCP 管理 | ✅ 已完成 | M10 |
| **M19** | Tools（API 工具）管理 | ✅ 已完成 | M10 |
| **M20** | Agent Guidance Copilot | ⏳ 计划中 | M16, M17 |

---

## 2. 依赖关系图

```text
M0 ──→ M1 ──→ M2 ──→ M3 ──→ M4
                       │
                       ├──→ M5 ──→ M6 ──→ M7 ──→ M10 ──→ M21
                       │           │              ↑
                       │           ├──→ M8 ───────┘
                       │           │
                       │           └──→ M9 ───────→ M10
                       │
                       └─────────────────────────→ M10
```

> M4（debate）可与 M5 并行开发，不阻塞主链。M8、M9 可与 M7 并行。

---

## M0 项目骨架

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M0.1 | 初始化 Python 项目 | `uv init`、`pyproject.toml`、依赖声明（参考 tech-stack.md 第 12 章） |
| M0.2 | 建立 src 目录结构 | `src/neo_stock_team/` 下的子包：`api/`、`models/`、`schemas/`、`engine/`、`tools/`、`memory/`、`db/`；顶层 `configs/examples/` |
| M0.3 | 配置管理 | `config.py`：基于 `pydantic-settings`，环境变量读取 `DATABASE_URL`、各 LLM Provider 的 API Key（`OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`DASHSCOPE_API_KEY`、`DEEPSEEK_API_KEY`、`GOOGLE_API_KEY`）、`SECRET_KEY`（JWT 签名）、`ACCESS_TOKEN_EXPIRE_MINUTES`、`REFRESH_TOKEN_EXPIRE_DAYS` 等 |
| M0.4 | 数据库连接 | `db/session.py`：async SQLAlchemy engine + session factory，支持 SQLite/PostgreSQL 切换 |
| M0.5 | 数据库类型适配 | `db/types.py`：`JSONType` 适配器（PG 用 JSONB，SQLite 用 JSON/TEXT） |
| M0.6 | FastAPI 入口 | `main.py`：lifespan 管理（DB 连接池初始化/关闭）、CORS、路由挂载 |
| M0.7 | 开发工具配置 | `ruff.toml`、`pyright` 配置、`pytest.ini` / `conftest.py` |
| M0.8 | CI 基础 | pre-commit hook（ruff + type check）、pytest 运行脚本 |

### 交付标准

- `uv run uvicorn neo_stock_team.main:app` 能启动并返回 `{"status": "ok"}`
- `uv run pytest` 能跑通空测试
- ruff check + type check 通过

---

## M1 核心数据模型与数据库

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M1.1 | User SQLAlchemy 模型 | `models/user.py`：id、username（唯一）、email、hashed_password（bcrypt）、role（admin/member）、is_active、timestamps |
| M1.2 | 认证端点 | `api/auth.py`：register（首个用户自动 admin）、login（返回 access_token + refresh_token）、refresh、me |
| M1.3 | 权限中间件 | `api/deps.py`：`get_current_user`（JWT 解析注入）、`require_admin`（Admin 守卫）依赖注入 |
| M1.4 | Agent SQLAlchemy 模型 | `models/agent.py`：name、role_description、system_prompt、guidance_prompt、model_config（JSONType）、tool_sources（JSONType）、`owner_id`（FK → users） |
| M1.5 | Department SQLAlchemy 模型 | `models/department.py`：name、work_mode、member_agent_ids（JSONType）、manager_agent_id、judge_agent_id（可选）、`owner_id`（FK → users） |
| M1.6 | Workflow SQLAlchemy 模型 | `models/workflow.py`：name、steps（JSONType）、topology（JSONType）、`owner_id`（FK → users） |
| M1.7 | 可观测性表模型 | `models/run.py`：WorkflowRun + StepRun；`models/result.py`：ResultDoc；`models/observability.py`：ObservabilityEvent。均参考设计文档 16.5。JSON 字段统一使用 `JSONType`。`agent_runs` 二期补充 |
| M1.8 | Alembic 初始化 | `alembic init`、配置 async driver、生成首次迁移。PG 专属 GIN 索引用 `if dialect == 'postgresql'` 条件判断 |
| M1.9 | Pydantic 请求/响应 schema | `schemas/`：UserCreate/UserResponse、AgentCreate/AgentResponse、DepartmentCreate/DepartmentResponse、WorkflowCreate/WorkflowResponse；包含 ToolSource、ModelConfig 子模型 |
| M1.10 | YAML 配置 schema | `schemas/yaml_config.py`：YAML import/export 的 Pydantic 模型，复用 M1.9 的子模型 |
| M1.11 | 基础 CRUD 函数 | `repositories/`：每个领域对应一个 repository（agent.py / department.py / workflow.py / run.py / result.py），async session 操作。查询默认按 `owner_id` 过滤，Admin 跳过。复杂 JSON 查询封装方言差异 |
| M1.12 | YAML import/export | `cli.py`：`uv run neo-stock-team import <file.yaml>`、`uv run neo-stock-team export --workflow <id>`。`api/config_io.py`：`POST /api/config/import`、`GET /api/config/export`。导入的资源自动归属操作者 |

### 交付标准

- `alembic upgrade head` 建表成功（SQLite + PostgreSQL 均验证），包含 `users` 表
- 注册/登录/刷新 token 端点测试通过
- CRUD 函数单元测试通过（含 owner_id 过滤验证）
- Pydantic schema 校验测试通过
- YAML import → DB → YAML export 往返一致性测试通过
- JSONType 在 SQLite 和 PostgreSQL 下行为一致

---

## M2 单 Agent 执行

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M2.1 | LLM Provider 注册表与工厂 | `engine/llm.py`：Provider 注册表（`PROVIDER_REGISTRY`）+ `create_chat_model(model_config)` 工厂函数。支持 7 种 provider：OpenAI、Anthropic、DeepSeek、DashScope、Gemini、OpenAI 兼容、LiteLLM（通过 `langchain-litellm` 接入 100+ 模型） |
| M2.2 | Tool 注册表（本地） | `tools/registry.py`：本地工具注册 + 按名称查找。`tools/base.py`：`@data_source_tool` 装饰器（标记工具返回为结构化数据） |
| M2.3 | MCP 工具适配 | `tools/registry.py`：`resolve_tool_sources(tool_sources) → list[BaseTool]`，本地工具直接查找，MCP 工具通过 `langchain-mcp-adapters` 转换。MCP 连接生命周期绑定 Workflow 运行 |
| M2.4 | Agent 执行器（自实现 ReAct） | `engine/agent.py`：自实现 ReAct 循环 — LLM 调用 → 工具调用 → 结果收集 → 循环。参考设计文档第 11 章 |
| M2.5 | 流式输出 | Agent 执行器支持在 ReAct 循环中逐 token 产出 SSE 事件（`agent.streaming_delta`、`agent.tool_calling`、`agent.tool_result`） |
| M2.6 | 上下文压缩 | `engine/context.py`：集成 `langmem` Short Term Memory（`summarize_messages`），在 ReAct 循环内每轮工具调用后检查并压缩 |
| M2.7 | data_attachments 自动收集 | 在 ReAct 循环中检测 `is_data_source` 标记的工具返回，自动收集为 `DataAttachment` 列表 |
| M2.8 | 示例工具 | 内置示例工具：`search_stock_info`、`get_financial_data`（标记为 `@data_source_tool`） |

### 交付标准

- 单个 Agent 能接收 prompt → 调工具 → 返回文本结果 + 可选 data_attachments
- 流式输出测试：能逐 token 产出 + SSE 事件格式正确
- 上下文压缩测试：模拟超长消息列表 → 自动摘要
- Provider 测试：至少 2 种 provider（OpenAI + 一种 OpenAI 兼容）创建 ChatModel 成功
- MCP 工具解析测试：mock MCP Server → `resolve_tool_sources` 返回 `BaseTool` 列表
- `@data_source_tool` 标记的工具返回自动收集为 data_attachments

---

## M3 Department sequential 模式

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M3.1 | WorkMode 接口 | `engine/work_modes/base.py`：抽象基类，定义 `execute(members, context) → MemberResults` 和 `finalize(manager, member_results, context) → FinalResult` |
| M3.2 | sequential 实现 | `engine/work_modes/sequential.py`：按顺序执行成员 Agent，收集各成员输出 |
| M3.3 | WorkMode 注册表 | `engine/work_modes/__init__.py`：`get_work_mode(name) → WorkMode` |
| M3.4 | Department 执行器 | `engine/department.py`：加载 Department 配置 → 调用 WorkMode → manager 收口 → 生成 final_result → 组装 DepartmentResultPackage |
| M3.5 | manager 收口逻辑 | manager 接收所有成员输出 + 上游结果 → 一次 LLM 整理 → 生成 `final_result`（流式） |
| M3.6 | Agent step 自动包装 | YAML step 配置 `agent:` 时，自动包装成单人 Department：合成 `department_id = "__auto_dept_{agent_id}"`，走简化路径（Agent 输出直接作为 final_result，跳过 manager 收口）；`StepRuntimeInfo.agent_id` 记录原始 Agent id |
| M3.7 | DepartmentResultPackage 组装 | 组装 `final_result` + `data_attachments` + 元数据，返回标准结果包 |

### 交付标准

- 3 Agent sequential Department 可运行，manager 收口产出 final_result
- 单人 Department 简化路径验证
- DepartmentResultPackage 结构正确

---

## M4 Department debate 模式

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M4.1 | debate WorkMode 实现 | `engine/work_modes/debate.py`：正方/反方交替发言 → 攻防若干轮 → judge 裁决 → manager 收口 |
| M4.2 | judge 角色逻辑 | judge 接收双方论点 → 裁决胜负或建议方向 → 输出裁决结果 |
| M4.3 | manager 与 judge 分离 | judge 裁决后 manager 独立生成正式 final_result，不合并为一人 |
| M4.4 | 轮次控制 | 可配置最大攻防轮次（默认 3），支持 judge 提前终止 |

### 交付标准

- 正方/反方各 1 Agent + 1 judge + 1 manager 的 debate Department 可完整运行
- judge 裁决结果正确注入 manager 收口
- 攻防轮次可配置、提前终止可触发

---

## M5 Workflow DAG 引擎

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M5.1 | WorkflowState 定义 | `engine/state.py`：TypedDict + reducer（`merge_upstream_results`、`merge_step_runtime`），参考设计文档第 7 章 |
| M5.2 | topology 解析 | 从 Workflow 配置解析 DAG 结构：steps + dependencies → 拓扑排序 + 并行分组 |
| M5.3 | prepare_step 节点 | 判断可执行 step → 提取 `latest_upstream_results` → 派发执行 |
| M5.4 | execute_department 节点 | 接收 step 配置 + `latest_upstream_results` → 调用 Department 执行器 → 写回 graph state |
| M5.5 | 线性 DAG 执行 | 先实现纯线性 Workflow（A → B → C），验证 state 流转 |
| M5.6 | 并行 DAG 执行 | 使用 `Send()` 或条件边实现并行分支 + reducer 合并 |
| M5.7 | checkpointer 集成 | 开发环境 `SqliteSaver`，每次运行绑定 `thread_id` |
| M5.8 | 配置快照 | Workflow 启动时快照完整配置（Agent + Department + Workflow），存入 RunInfo |
| M5.9 | Workflow 最终输出 | DAG 终端节点结果包集合组装 |

### 交付标准

- 3-step 线性 Workflow 完整运行，结果包逐级流转
- 2 分支并行 Workflow 完整运行，reducer 正确合并
- `get_state` 能查到最新 state，checkpointer 持久化正常

---

## M6 API 层与 SSE 流式输出

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M6.1 | Agent CRUD API | `api/agents.py`：`POST /api/agents`、`GET /api/agents`、`GET /api/agents/{id}`、`PUT /api/agents/{id}`、`DELETE /api/agents/{id}` |
| M6.2 | Department CRUD API | `api/departments.py`：同上模式（`/api/departments/...`） |
| M6.3 | Workflow CRUD API | `api/workflows.py`：同上模式（`/api/workflows/...`）+ `GET /api/workflows/{workflow_id}/topology`（返回 DAG 结构） |
| M6.4 | 进程内事件总线 | `engine/events.py`：`EventBus` 类（asyncio.Queue 后台广播）。API：`register(workflow_run_id) -> Queue`（同步，立即注册）+ `consume(q)` async generator + `unregister(workflow_run_id, q)` + `publish(workflow_run_id, event)` + `close_channel(workflow_run_id)`。参考设计文档 §14.3 |
| M6.5 | Workflow 执行器 | `engine/executor.py`：`execute_workflow(workflow_run_id, ...)` 异步函数。对每条 `graph.astream_events` **§16.4 业务状态变更事件**（排除 `agent.streaming_delta` 等纯流式 SSE 事件，仅写管道 A）：① `insert_observability_event()` 先落库（DB 生成 `seq`）② 再 `EventBus.publish(event + seq)` 发布到实时流；保证实时流和历史回放使用同一 `seq`。成功/失败均更新 `workflow_runs.status` |
| M6.6 | Workflow 运行 API | `api/runs.py`：`POST /api/workflows/{workflow_id}/run` → 创建 `workflow_runs` 记录（status=pending）→ `asyncio.create_task(execute_workflow)` → 返回 `workflow_run_id` |
| M6.7 | SSE 流式端点 | `api/streams.py`：`GET /api/workflows/runs/{workflow_run_id}/stream?last_seq=0`。实现“先注册、再回放、去重”方案：① `event_bus.register(workflow_run_id)` 同步注册队列（立即缓冲）② `replay_history(after_seq=last_seq)` 回放历史 ③ `event_bus.consume(q)` drain 缓冲；每条 SSE 携带 `id: <seq>`，客户端去重。前端用 fetch-based SSE 客户端而非原生 `EventSource` |
| M6.8 | 取消运行 API | `api/runs.py`：`POST /api/workflows/runs/{workflow_run_id}/cancel` → 发送取消信号，当前 step 完成后停止，status 改为 cancelled |
| M6.9 | 运行状态查询 | `api/runs.py`：`GET /api/workflows/runs/{workflow_run_id}` → 返回运行状态、当前 step、已完成结果 |
| M6.10 | 服务重启中断恢复 | FastAPI lifespan 启动时查询 running/pending 的运行记录，批量标记为 interrupted |

### 交付标准

- CRUD API 全部可用，OpenAPI 文档自动生成
- `POST /run` → SSE 订阅 → 能收到流式事件，两条请求完全独立
- SSE 断开后重连，能先收到历史事件再接实时流
- 取消 API 测试：发送 cancel → 当前 step 完成后停止
- 服务重启后 running 状态的运行被标记为 interrupted

---

## M7 可观测性与结果留档

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M7.1 | workflow_runs 写入 | Workflow 启动/完成/失败时写入 `workflow_runs` 表 |
| M7.2 | step_runs 写入 | 每个 step 开始/阶段变化/完成时写入 `step_runs` 表。`department:` step 填入真实 `department_id`；`agent:` step 填入合成 `department_id`（`__auto_dept_{agent_id}`）并设 `agent_id` |
| M7.3 | result_docs 写入 | Department 完成时向 `result_docs` 表写入三类行：① `final_result`（doc_type=final_result, source_type=department, source_id=department_id）② `data_attachments`（doc_type=data_attachment, source_type=department）③ 每个成员 Agent 的输出（doc_type=agent_output, source_type=agent, source_id=agent_id）。均关联 `workflow_run_id` + `step_run_id`，`source_type/source_id` 标识产出来源 |
| M7.4 | observability_events 写入 | §16.4 业务状态变更事件同时通过 SSE 推送和写入 `observability_events` 表（事件类型参考设计文档 §16.4） |
| M7.5 | 运行历史查询 API | `GET /api/workflows/runs`（分页）、`GET /api/workflows/runs/{workflow_run_id}/steps`、`GET /api/workflows/runs/{workflow_run_id}/docs` |
| M7.6 | 结果文档查询 API | `GET /api/result-docs/{id}` 返回文档正文 |

### 交付标准

- Workflow 完整运行后，四张表（workflow_runs、step_runs、result_docs、observability_events）均有正确记录
- 运行历史 API 能按时间倒序返回
- result_docs 与 graph state 中的 final_result 内容一致

---

## M8 错误处理与重试

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M8.1 | LLM 调用重试 | 3 次 exponential backoff，retryable: timeout/rate_limit/5xx |
| M8.2 | 工具调用重试 | 2 次 fixed interval，retryable: timeout/connection_error |
| M8.3 | Agent 失败传播 | Agent 标记 failed → manager 收口时注入失败信息 |
| M8.4 | Department on_failure 策略 | 支持 `fail_workflow`（默认）和 `skip_and_continue`（下游注入占位包） |
| M8.5 | 失败占位包生成 | `skip_and_continue` 时生成占位 DepartmentResultPackage |
| M8.6 | Workflow 失败处理 | 任一 step `fail_workflow` → 终止 Workflow，记录失败原因到 workflow_runs |

### 交付标准

- 模拟 LLM 超时 → 重试 3 次 → Agent 标记 failed
- Agent 失败后 manager 仍能收口（基于其他成员结果）
- `skip_and_continue` 策略下游能收到占位包并继续执行

---

## M9 前端核心页面

### 任务列表

| ID | 任务 | 说明 |
|----|------|------|
| M9.1 | Next.js 项目初始化 | `create-next-app`、shadcn/ui 安装、Tailwind 配置、目录结构 |
| M9.2 | 布局与导航 | App 全局布局、侧边栏导航（Agent / Department / Workflow / 运行记录） |
| M9.3 | Agent 管理页 | Agent 列表 + 创建/编辑表单（name、role、prompt、model 选择、tools 选择） |
| M9.4 | Department 管理页 | Department 列表 + 创建/编辑表单（work_mode 选择、成员 Agent 选择、manager/judge 指定） |
| M9.5 | Workflow 编辑器 | DAG 拖拽构建（`@xyflow/react` ReactFlow v12）：添加 step、定义依赖、配置 on_failure |
| M9.6 | Workflow 运行页 | 启动按钮 + SSE 流式展示（按 Department 分区显示进度和 streaming delta） |
| M9.7 | 报告查看页 | final_result 渲染（Markdown）+ data_attachments 列表展示 |
| M9.8 | 运行历史页 | workflow_runs 时间线、step 状态概览、跳转到报告 |
| M9.9 | API 对接层 | TanStack Query hooks、fetch-based SSE（`@microsoft/fetch-event-source`）封装、Zustand store；SSE 请求统一注入 `Authorization: Bearer` |

### 交付标准

- 五条用户主线完整可走通：创建 Agent → 组建 Department → 构建 Workflow → 运行 → 查看报告
- SSE 流式输出在页面上实时展示
- 所有 CRUD 操作可用

---

## M10 集成测试与端到端验证

### 任务列表

| ID | 任务 | 状态 | 说明 |
|----|------|------|------|
| M10.1 | 示例 Workflow：股票分析 | ✅ | `configs/examples/stock-analysis-simple.yaml`（线性 2-step）和 `stock-analysis-full.yaml`（并行 5-step DAG） |
| M10.2 | E2E 后端测试 | ✅ | `tests/test_e2e_workflow.py`，5 个测试：API 导入 → 运行 → 查询 result_docs、step_runs、config_snapshot |
| M10.3 | 错误场景测试 | ✅ | `tests/test_e2e_errors.py`，4 个测试：`fail_workflow` / `skip_and_continue` 策略、工具不存在错误、混合策略 |
| M10.4 | 并行 DAG 测试 | ✅ | `tests/test_e2e_parallel_dag.py`，5 个测试：钻石 DAG 两分支执行、merge 收到两路结果、reducer 合并正确性 |
| M10.5 | 性能基准 | ⏭️ 跳过 | 不影响功能性测试，可在 M14 Redis 集成后补充 |
| M10.6 | 文档更新 | ✅ | README 路线图、当前限制、dev-plan.md 里程碑状态更新 |

### 交付标准

- 一期 E2E 全部 14 个集成测试通过，全套 181 个测试无回归
- 并行 DAG 并发 AsyncSession 冲突问题已记录并修复（`mock_graph_repos` 模式）
- 示例 YAML 配置已通过 schema 校验

---

## 一期增强路线图

### M21 Workflow Collector（一期增强）

| ID | 任务 | 说明 |
|----|------|------|
| M21.1 | Collector 数据模型 | `models/collector.py`：Collector SQLAlchemy 模型，字段含 `name`、`description`、`guidance_prompt`、`model_config`、`tool_sources`、`exclusive_tool_sources`、`owner_id` |
| M21.2 | Alembic 迁移 | 新增 `collectors` 表；为 `workflows` 增加可选 `collector_id`；为 `step_runs` 增加可选 `collector_id`；`result_docs.source_type` 支持 `collector` |
| M21.3 | Repository 与 Schema | `repositories/collector.py` + `schemas/collector.py`：Collector CRUD、owner_id 过滤、Pydantic 请求/响应模型 |
| M21.4 | Collector CRUD API | `api/collectors.py`：`POST /api/collectors`、`GET /api/collectors`、`GET /api/collectors/{id}`、`PUT /api/collectors/{id}`、`DELETE /api/collectors/{id}` |
| M21.5 | Workflow 绑定 Collector | `models/workflow.py` / `schemas/workflow.py` / `api/workflows.py`：Workflow 创建与编辑时可选 `collector_id` |
| M21.6 | Collector Prompt 组装 | `engine/collector.py`：拼装固定系统提示词 + 下游节点画像摘要 + 用户 `guidance_prompt` + 本次 `user_input` |
| M21.7 | 隐藏首节点注入 | `engine/graph.py` / `engine/topology.py`：若 Workflow 绑定 Collector，则运行时注入 `__collector__`，并将其追加到所有用户 step 的依赖中 |
| M21.8 | Collector 执行与结果写入 | Collector 复用现有 Agent 执行链，在允许工具池内由 LLM 决定实际调用；完成后写入 `step_runs`、`result_docs`、`upstream_results["__collector__"]` |
| M21.9 | Collector 专属工具剥离 | 运行时计算后续节点有效工具集：`effective_tools = declared_tools - exclusive_tool_sources`，一期只做全局精确匹配剥离 |
| M21.10 | YAML import/export 扩展 | `schemas/yaml_config.py` / `api/config_io.py`：支持 `collectors` 区段和 `workflow.collector_id` 的导入导出 |
| M21.11 | 前端 Collector 管理页 | 新增 Collector 列表与表单：名称、说明、模型、guidance_prompt、工具池、Collector 专属工具 |
| M21.12 | Workflow 编辑器挂载能力 | Workflow 创建/编辑页新增 `Collector` 下拉选择；挂载后在 DAG 上展示只读的系统首节点提示 |
| M21.13 | 前后端测试 | 后端：Collector CRUD、Workflow 挂载、隐藏首节点、专属工具剥离；前端：Collector 页面路由、Workflow 表单挂载与保存 |

**交付标准**：

- 用户可手动创建 Collector，并配置 guidance prompt 与可用工具池
- Workflow 可手动选择是否挂载某个 Collector
- Workflow 运行时，Collector 先于所有用户 step 执行
- 后续用户 step 默认都能读取 `__collector__` 的结果包
- `exclusive_tool_sources` 能在本次运行里从后续节点工具集中被剥离
- YAML import/export 能覆盖 Collector 与 Workflow 挂载关系

---

## 二期路线图

### M11 Department LangGraph 子图迁移

| ID | 任务 | 说明 |
|----|------|------|
| M11.1 | Department 内部改为 StateGraph | 每个协作步骤（成员执行、judge、manager）作为子图节点 |
| M11.2 | 子图 checkpointer | Department 内部状态可 checkpoint，支持中断恢复 |
| M11.3 | Department 级 HITL | `interrupt()` 用于审阅、修订等场景 |
| M11.4 | stream_events 对接 | Department 内部事件通过 LangGraph 原生 stream_events 暴露 |

**触发条件**：一期至少 2 条 Workflow 生产稳定运行 / 出现 Department 内部 HITL 需求 / 需要内部 checkpoint 恢复

### M12 扩展工作模式

| ID | 任务 | 说明 |
|----|------|------|
| M12.1 | board_collaboration | 董事会风格：所有成员同时发言 → manager 综合 |
| M12.2 | roundtable | 圆桌讨论：多轮自由发言 |
| M12.3 | sequential_review | 流水线审查：后一成员审查并修改前一成员输出 |

### M13 Semantic Memory

| ID | 任务 | 说明 |
|----|------|------|
| M13.1 | AsyncPostgresStore 集成 | langmem Semantic Memory 持久化到 PostgreSQL |
| M13.2 | Background Memory Formation | Workflow 完成后异步提取关键发现 |
| M13.3 | 执行前知识检索 | Agent 执行前搜索历史知识，注入为已知背景 |

### M14 Redis 集成

| ID | 任务 | 说明 |
|----|------|------|
| M14.1 | Redis 连接管理 | FastAPI lifespan 中初始化 Redis 连接池 |
| M14.2 | SSE 多实例广播 | Redis Pub/Sub 替代进程内广播 |
| M14.3 | 分布式 Rate Limit | 基于 Redis 的 LLM API 限流 |

### M15 Agent 级可观测性

| ID | 任务 | 说明 |
|----|------|------|
| M15.1 | agent_runs 表写入 | 记录每个 Agent 的输入摘要、工具调用、输出、token 用量 |
| M15.2 | LangSmith 集成 | 可选 trace 观测开关 |

### M16 前端二期

| ID | 任务 | 说明 |
|----|------|------|
| M16.1 | Agent 执行详情视图 | 输入摘要、工具调用时间线、Agent 输出 |
| M16.2 | Prompt 调试面板 | 查看上下文构建过程（调试模式） |
| M16.3 | 运行对比 | 同一 Workflow 不同运行结果对比 |

### M17 Model 管理

| ID | 任务 | 说明 |
|----|------|------|
| M17.1 | LLMConfig 数据模型 | `models/llm_config.py`：LLMConfig SQLAlchemy 模型，字段含 provider、model、base_url、api_key_encrypted、api_key_env、temperature、max_tokens、extra_params（JSONType）、owner_id |
| M17.2 | API Key 加密模块 | `utils/crypto.py`：AES-256-GCM 加密/解密 API Key，密钥来自 `SECRET_KEY`；API 返回时脱敏（前 4 + 后 4 位） |
| M17.3 | Alembic 迁移 | 新增 `llm_configs` 表迁移脚本 |
| M17.4 | Repository 层 | `repositories/llm_config.py`：CRUD + owner_id 过滤 + 引用检查（删除前校验是否被 Agent 引用） |
| M17.5 | Pydantic Schema | `schemas/llm_config.py`：LLMConfigCreate / LLMConfigUpdate / LLMConfigResponse（api_key 脱敏）/ LLMTestResult |
| M17.6 | LLM 连通性测试 | `engine/llm.py`：`test_llm_config(config)` 函数，发送最小化 Chat Completion 请求验证连通性，返回成功/失败/延迟/错误 |
| M17.7 | CRUD API | `api/llm_configs.py`：POST / GET / GET{id} / PUT / DELETE + `POST /{id}/test` 测试端点 |
| M17.8 | Agent ModelConfig 扩展 | Agent 的 `model_config` 支持 `llm_config_id` 字段引用已配置 LLM，运行时解析优先级：llm_config_id > 内联配置 |
| M17.9 | 前端 Model 管理页 | 列表+创建/编辑表单+测试按钮+删除确认；Agent 创建表单 LLM 选择改为下拉列表 |
| M17.10 | YAML 扩展 | YAML 配置支持 `llm_configs` 区段，import/export 支持 |

**交付标准**：

- LLM 配置 CRUD 全部可用，API Key 加密存储、API 返回脱敏
- 连通性测试可验证模型配置有效性（至少支持 OpenAI 兼容 + 原生 provider）
- Agent 创建可引用已配置 LLM，运行时从引用配置创建 ChatModel
- 删除被引用的 LLM 配置时返回 409 + 关联 Agent 列表

### M18 MCP 管理

| ID | 任务 | 说明 |
|----|------|------|
| M18.1 | MCPServer 数据模型 | `models/mcp_server.py`：MCPServer SQLAlchemy 模型，字段含 transport_type、uri、command、args_json、env_encrypted、headers_encrypted、discovered_tools_json、last_tested_at、owner_id |
| M18.2 | Alembic 迁移 | 新增 `mcp_servers` 表迁移脚本 |
| M18.3 | Repository 层 | `repositories/mcp_server.py`：CRUD + owner_id 过滤 + 引用检查 |
| M18.4 | Pydantic Schema | `schemas/mcp_server.py`：MCPServerCreate / MCPServerUpdate / MCPServerResponse / MCPTestResult / MCPToolInfo |
| M18.5 | MCP 连接测试与工具发现 | `tools/mcp_manager.py`：连接 MCP Server → `list_tools()` → 缓存已发现工具到 `discovered_tools_json` 字段；支持 sse / streamable_http / stdio 三种 transport，敏感配置加密存储 |
| M18.6 | MCP 单工具调试 | `tools/mcp_manager.py`：`invoke_mcp_tool(server_id, tool_name, args)` 函数，建立短连接调用指定工具并返回结果 |
| M18.7 | CRUD API | `api/mcp_servers.py`：POST / GET / GET{id} / PUT / DELETE + `POST /{id}/test` 测试端点 + `GET /{id}/tools` 工具列表 + `POST /{id}/tools/{tool_name}/invoke` 单工具调试 |
| M18.8 | Agent tool_sources 扩展 | `tool_sources` 的 MCP 类型支持 `mcp_server_id` 字段引用已注册 MCP Server；`resolve_tool_sources()` 扩展支持从 DB 查询 MCP Server 配置 |
| M18.9 | 前端 MCP 管理页 | 列表+创建/编辑表单（transport 类型切换 UI）+测试按钮+工具发现展示+单工具调试面板；Agent 创建表单 MCP 工具选择改为 Server 列表 + 工具勾选 |
| M18.10 | YAML 扩展 | YAML 配置支持 `mcp_servers` 区段，import/export 支持，默认导出不包含密钥明文 |

**交付标准**：

- MCP Server CRUD 全部可用，支持 sse / streamable_http / stdio 三种 transport 配置
- 连接测试可验证 Server 可达，自动发现并缓存工具列表
- 单工具调试可填参数、调用、查看返回结果
- Agent 创建可引用已注册 MCP Server 并选择其中的工具
- 删除被引用的 MCP Server 时返回 409 + 关联 Agent 列表

### M19 Tools（API 工具）管理

| ID | 任务 | 说明 |
|----|------|------|
| M19.1 | APITool 数据模型 | `models/api_tool.py`：APITool SQLAlchemy 模型，字段含 method、url、headers、body_template、params_schema（JSONType）、response_extract、auth_type、auth_config（JSONType）、is_data_source、data_type、owner_id |
| M19.2 | Alembic 迁移 | 新增 `api_tools` 表迁移脚本 |
| M19.3 | Repository 层 | `repositories/api_tool.py`：CRUD + owner_id 过滤 + 引用检查 |
| M19.4 | Pydantic Schema | `schemas/api_tool.py`：APIToolCreate / APIToolUpdate / APIToolResponse / APIToolTestResult |
| M19.5 | 参数模板引擎 | `tools/api_wrapper.py`：URL / body / query_params 占位符解析、参数值 URL 编码、安全序列化 |
| M19.6 | API 工具运行时包装 | `tools/api_wrapper.py`：`DynamicAPITool(BaseTool)` — 从 `api_tools` 配置动态生成 LangChain BaseTool，支持 `is_data_source` 标记 |
| M19.7 | SSRF 防护 | `tools/api_wrapper.py`：URL 目标地址校验，禁止访问内网地址（127.0.0.1、10.*、172.16-31.*、192.168.*、localhost） |
| M19.8 | 测试调用 | `tools/api_wrapper.py`：`test_api_tool(tool, args)` 函数，执行 HTTP 请求并返回完整调试信息（状态码、延迟、原始/提取后响应） |
| M19.9 | CRUD API | `api/api_tools.py`：POST / GET / GET{id} / PUT / DELETE + `POST /{id}/test` 测试端点 |
| M19.10 | Agent tool_sources 扩展 | `tool_sources` 新增 `api` 类型，`resolve_tool_sources()` 扩展支持 `api` → 查 DB → 包装为 `DynamicAPITool` |
| M19.11 | 前端 Tools 管理页 | 列表+创建/编辑表单（含 JSON Schema 编辑器）+测试面板（填参数、查看请求/响应）+删除确认；Agent 创建表单新增 API 工具选择 |
| M19.12 | YAML 扩展 | YAML 配置支持 `api_tools` 区段，import/export 支持 |

**交付标准**：

- API 工具 CRUD 全部可用，支持 GET/POST/PUT/DELETE 四种 HTTP 方法
- 参数模板占位符正确解析，URL / body / query 参数注入准确
- 测试调用可填参数、发送请求、查看 HTTP 状态码与响应
- SSRF 防护测试：内网地址请求被拒绝
- Agent 创建可引用 API 工具，运行时自动包装为 BaseTool
- `is_data_source=true` 的 API 工具返回值自动收集为 data_attachments

### M20 Agent Guidance Copilot

| ID | 任务 | 说明 |
|----|------|------|
| M20.1 | Copilot 流式协议 Schema | `schemas/agent.py` 或独立 schema：定义 `GuidanceCopilotMessage`、`GuidanceCopilotRequest`、候选草稿结构与流式事件载荷 |
| M20.2 | 专用流式接口 | `api/agents.py`：新增 `POST /api/agents/guidance-copilot/stream`，接收当前 Agent 草稿、Copilot 模型配置和临时聊天记录 |
| M20.3 | Copilot 执行服务 | `engine/llm.py` 或独立服务模块：根据 `copilot_llm_config_id` 创建 ChatModel，先流式输出 `assistant_message`，再产出 `candidate_guidance_prompt` |
| M20.4 | 编辑页工作台布局 | `frontend`：Agent 编辑页升级为左右分栏，左侧保留 `AgentForm`，右侧新增固定 `Guidance Copilot` 聊天栏 |
| M20.5 | Copilot 模型选择器 | 复用 `llm_configs` 配置池，右侧单独选择 Copilot 使用的模型，并明确提示“仅用于生成工作指导” |
| M20.6 | 临时会话状态管理 | 前端本地状态维护本次编辑中的聊天记录、候选草稿、错误状态；刷新页面即清空，不入库 |
| M20.7 | 候选草稿卡片 | Copilot 每轮返回候选 `guidance_prompt` 草稿；用户点击“应用到 Guidance Prompt”后，才写回左侧表单 |
| M20.8 | 回归测试 | 后端接口测试 + 前端编辑页交互测试：模型选择、流式聊天请求、草稿回填、用户手动保存 |

**交付标准**：

- Agent 编辑页右侧存在固定 Guidance Copilot 聊天栏
- Copilot 可独立选择模型，不影响 Agent 自身运行模型
- 多轮对话可持续生成和优化候选 `guidance_prompt`
- 用户点击“应用到 Guidance Prompt”后，左侧字段正确回填且不自动覆盖
- 聊天记录仅本次编辑会话有效，刷新后清空
- API 与前端测试覆盖主路径：发送消息 → 返回回复与候选草稿 → 应用回填 → 保存成功

---

## 验收标准

### 一期完成标准

1. 示例 5-step 股票分析 Workflow 可完整运行并产出报告
2. 支持 `sequential` + `debate` 两种工作模式
3. 流式输出可在前端实时展示
4. 错误处理五层策略全部实现（`retry_department` 除外）
5. 运行历史可查询、结果文档可浏览
6. DAG 并行执行正确（reducer 合并）
7. 单人 Department 简化路径正常
8. 配置快照绑定每次运行
9. 支持 7 种 LLM 提供商（OpenAI、Anthropic、DeepSeek、DashScope、Gemini、OpenAI 兼容、LiteLLM）
10. Agent 支持本地 Tool + MCP Server 两种工具来源
11. YAML 配置 import/export 完整可用
12. SQLite / PostgreSQL 双环境功能一致（JSONType 适配）
13. 多用户认证授权可用（注册/登录/JWT + Admin/Member 双角色 + 资源归属隔离）
14. 运行生命周期完整（后台任务执行 + SSE 解耦订阅 + 取消 + 重连补历史 + 重启标记中断）

### 一期增强完成标准

1. Collector 资源 CRUD 可用，且遵循 owner_id 隔离规则
2. Workflow 可手动挂载一个 Collector，也可选择不挂载
3. Collector prompt 由系统摘要下游节点需求，并叠加用户 `guidance_prompt`
4. Collector 在已选工具池内自主决定实际调用哪些工具
5. Workflow 运行时会先执行隐藏 `__collector__` 节点，再执行用户 step
6. 后续用户 step 默认可见 Collector 的 `data_attachments`
7. `exclusive_tool_sources` 能在本次运行里从后续节点工具集中全局剥离
8. YAML import/export 可完整覆盖 Collector 与 Workflow 挂载关系

### 二期完成标准

1. Department 内部迁移为 LangGraph 子图，支持 checkpoint 和 HITL
2. 至少新增 1 种工作模式
3. Semantic Memory 可跨 Workflow 复用知识
4. Redis 支持多实例部署
5. Agent 级执行详情可在前端查看
6. Skill Pack 支持（工具 + prompt 打包复用）
7. Model 管理：LLM 配置集中管理（CRUD + 加密存储 API Key + 连通性测试），Agent 创建从配置列表选择
8. MCP 管理：MCP Server 集中注册（CRUD + 连接测试 + 工具发现 + 单工具调试），Agent 按需选择工具
9. API 工具管理：自定义 HTTP API 工具（CRUD + 参数模板 + 测试调用 + SSRF 防护），运行时包装为 BaseTool
10. Agent Guidance Copilot：编辑页支持多轮对话生成 `guidance_prompt`，使用独立 Copilot 模型，并通过候选草稿卡片手动回填
