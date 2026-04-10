# Neo Stock Team

[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![LangGraph](https://img.shields.io/badge/LangGraph-1.0%2B-121212)](https://www.langchain.com/langgraph)
[![LangChain](https://img.shields.io/badge/LangChain-Core-1.0%2B-1C3C3C)](https://www.langchain.com/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0%2B-D71F00?logo=sqlalchemy&logoColor=white)](https://www.sqlalchemy.org/)
[![Alembic](https://img.shields.io/badge/Alembic-1.13%2B-222222)](https://alembic.sqlalchemy.org/)
[![SQLite](https://img.shields.io/badge/SQLite-Development-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Production-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![uv](https://img.shields.io/badge/uv-Package%20Manager-5C5CFF)](https://github.com/astral-sh/uv)

Neo Stock Team 是一个面向股票研究场景的多 Agent 协作平台。你可以把不同职责的分析师 Agent 组织成 Department，再把多个 Department 或单个 Agent 串成 Workflow，形成一条可复用、可配置、可持续扩展的研究流水线。

当前项目已完成 M0-M10，具备完整的多 Agent 协作、Workflow DAG 编排、REST API + SSE 实时推流、可观测性留档、错误处理与重试策略、前端核心页面，以及端到端集成测试。

## 核心能力

- Agent 管理：支持创建具备角色描述、提示词、模型配置、工具来源的专业分析 Agent。
- Department 协作：已支持 `sequential` 和 `debate` 两种工作模式。
- Workflow DAG：支持线性和并行依赖编排，支持多 step 结果流转。
- YAML 配置：支持通过 YAML 批量导入和导出 Agent、Department、Workflow。
- 多模型接入：支持 OpenAI、Anthropic、Gemini、DeepSeek、DashScope、LiteLLM 和通用 OpenAI 兼容接口。
- 数据库存储：开发环境可直接使用 SQLite，生产环境可切换 PostgreSQL。
- 类型与测试：项目内置 Pydantic、Pyright、Pytest、Ruff，便于持续开发与维护。

## 当前进度

| 里程碑 | 状态 | 说明 |
|---|---|---|
| M0 | 已完成 | 项目骨架、配置管理、数据库连接、FastAPI 入口 |
| M1 | 已完成 | 用户、Agent、Department、Workflow、Run、Result 等模型与 CRUD |
| M2 | 已完成 | 单 Agent 执行、自实现 ReAct、工具注册、上下文压缩 |
| M3 | 已完成 | Department `sequential` 模式 |
| M4 | 已完成 | Department `debate` 模式 |
| M5 | 已完成 | Workflow DAG 引擎、拓扑校验、并行调度、checkpointer 集成 |
| M6 | 已完成 | FastAPI 运行 API、SSE 实时流式输出、完整 CRUD 接口 |
| M7 | 已完成 | workflow_runs / step_runs / result_docs / observability_events 四表留档 |
| M8 | 已完成 | 五层错误处理策略、on_failure 配置、失败占位包 |
| M9 | 已完成 | Next.js 前端核心页面、Agent/Department/Workflow/Run 管理界面 |
| M10 | 已完成 | E2E 集成测试（Happy Path / 错误场景 / 并行 DAG）、示例 YAML 配置 |
| M17 | 已完成 | LLM 配置管理（CRUD + API Key 脱敏 + 连通性测试 + 设为默认） |
| M18 | 已完成 | MCP Server 管理（CRUD + 连通性测试 + 工具列表 + 工具调用） |
| M19 | 已完成 | API 工具管理（CRUD + 草稿测试 + 配置测试） |
| M21 | 已完成 | Workflow Collector（CRUD + 工具剥离 + 注入首节点执行 + exclusive 子集校验） |

## 适用场景

- 股票基本面、市场面、事件面、风险面等多角色协作研究
- 将“数据收集 → 分析 → 辩论 → 结论”固化为可复用流程
- 通过 YAML 管理团队配置，方便版本控制和分享
- 作为面向金融研究的 LangGraph / LangChain 实战后端工程模板

## 快速开始

### 1. 环境要求

- Python 3.12+
- Node.js 18+
- uv
- SQLite（默认）或 PostgreSQL（生产推荐）

### 2. 安装依赖

```bash
git clone <your-repo-url>
cd neo_stock_team

# 后端依赖
UV_CACHE_DIR=/tmp/uv-cache uv sync

# 前端依赖
cd frontend && npm install && cd ..
```

### 3. 创建配置文件

复制模板，按需修改：

```bash
cp config.yaml.example config.yaml
```

`config.yaml` 关键字段说明：

```yaml
# 数据库（默认 SQLite，开箱即用）
database:
  type: sqlite
  path: ./dev.db
  # PostgreSQL 时改为：
  # type: postgresql
  # host: localhost
  # port: 5432
  # user: postgres
  # password: ""
  # name: neo_stock

# 认证（必填）
auth:
  secret_key: "please-change-this-to-a-long-random-string"
  cookie_secure: false    # 本地 HTTP 开发设为 false；生产改为 true

# 大模型供应商（按需填入至少一个 api_key）
models:
  default: "openai/gpt-4o"   # 格式：<provider>/<model-id>
  openai:
    api_key: ""
    base_url: ""             # 代理时填写
  deepseek:
    api_key: ""
    # extra_body:            # 推理模式示例
    #   thinking:
    #     type: enabled
    #     budget_tokens: 8000
  # anthropic / dashscope / gemini / litellm / openai_compatible 同上

# 应用
app:
  debug: false
```

> `config.yaml` 已被 `.gitignore` 忽略，不会提交到版本控制。  
> Docker / CI 场景可直接使用环境变量覆盖（优先级：环境变量 > config.yaml > 默认值），  
> 格式：`AUTH__SECRET_KEY=xxx`（双下划线分隔嵌套路径）。

### 4. 初始化数据库

```bash
UV_CACHE_DIR=/tmp/uv-cache uv run alembic upgrade head
```

### 5. 启动后端

```bash
UV_CACHE_DIR=/tmp/uv-cache uv run uvicorn neo_stock_team.main:app --reload --port 53001
```

后端地址：

| 用途 | 地址 |
|------|------|
| 健康检查 | `http://127.0.0.1:53001/api/health` |
| Swagger UI | `http://127.0.0.1:53001/docs` |
| ReDoc | `http://127.0.0.1:53001/redoc` |

### 6. 启动前端

另开终端：

```bash
cd frontend
npm run dev
```

前端默认在 `http://localhost:53000` 运行，自动代理 API 请求到后端 `53001` 端口。

## 使用流程

### 1. 注册第一个用户

第一个注册用户会成为管理员。你可以直接通过 OpenAPI 页面调用：

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`

### 2. 创建 Agent

通过 `POST /api/agents` 创建分析师 Agent，典型字段包括：

- `name`
- `role_description`
- `system_prompt`
- `guidance_prompt`
- `model_config`
- `tool_sources`

> Agent 编辑页现已提供 `Guidance Copilot` 第一版：用户可在右侧固定聊天栏中通过多轮对话生成候选 `guidance_prompt`，确认后再一键回填到表单。

### 3. 创建 Department

通过 `POST /api/departments` 把多个 Agent 组织成一个协作单元。

当前支持：

- `sequential`：顺序协作，后续成员读取前序成员输出
- `debate`：多空辩论，包含 judge 裁决与 manager 收口

### 4. 创建 Workflow

通过 `POST /api/workflows` 组装研究流程。Workflow 的每个 step 必须且只能引用一种目标：

- `agent`
- `department`

当前已支持：

- 线性 DAG：`A -> B -> C`
- 并行 DAG：`A -> {B, C} -> D`
- 上游结果包流转
- DAG 拓扑校验和执行准备

### 5. YAML 导入导出

你也可以直接使用 YAML 管理配置。

导入：

```bash
UV_CACHE_DIR=/tmp/uv-cache uv run neo-stock-team import configs/examples/your-workflow.yaml
```

导出：

```bash
UV_CACHE_DIR=/tmp/uv-cache uv run neo-stock-team export --workflow <workflow_id>
```

也支持 API：

- `POST /api/config/import`
- `GET /api/config/export?scope=workflow&id=<id>`

## YAML 示例

```yaml
version: "1"

agents:
  - id: data_collector
    name: 数据搜集员
    role_description: 负责搜集股票基础数据
    system_prompt: |
      你是一名专业的金融数据搜集员，负责通过工具搜集原始数据。
    model:
      provider: openai
      model: gpt-4o
      temperature: 0.1
    tool_sources:
      - type: local
        name: search_stock_info
      - type: local
        name: get_financial_data

departments:
  - id: research_dept
    name: 研究部门
    work_mode: sequential
    members: [data_collector]
    objective: 搜集并整理原始数据

workflow:
  name: 股票研究示例
  description: 数据搜集与研究的最小示例
  steps:
    - id: collect
      department: research_dept
```

## 已开放的 API

### 认证

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `GET /api/auth/me`

### Agent

- `POST /api/agents`
- `GET /api/agents`
- `GET /api/agents/{agent_id}`
- `PUT /api/agents/{agent_id}`
- `DELETE /api/agents/{agent_id}`
- `POST /api/agents/guidance-copilot/stream`

### Department

- `POST /api/departments`
- `GET /api/departments`
- `GET /api/departments/{department_id}`
- `PUT /api/departments/{department_id}`
- `DELETE /api/departments/{department_id}`

### Workflow

- `POST /api/workflows`
- `GET /api/workflows`
- `GET /api/workflows/{workflow_id}`
- `PUT /api/workflows/{workflow_id}`
- `DELETE /api/workflows/{workflow_id}`

### Workflow 运行

- `POST /api/workflows/{workflow_id}/run`：启动 Workflow 运行
- `GET /api/workflows/runs`：列出所有运行记录
- `GET /api/workflows/runs/{run_id}`：运行详情（含 step_runs）
- `GET /api/workflows/runs/{run_id}/steps`：所有 Step 运行记录
- `GET /api/workflows/runs/{run_id}/docs`：结果文档列表
- `POST /api/workflows/runs/{run_id}/cancel`：取消运行
- `GET /api/workflows/runs/{run_id}/stream`：SSE 实时事件流

### LLM 配置（M17）

- `POST /api/llm-configs`
- `GET /api/llm-configs`
- `GET /api/llm-configs/{config_id}`
- `PUT /api/llm-configs/{config_id}`
- `DELETE /api/llm-configs/{config_id}`
- `POST /api/llm-configs/{config_id}/set-default`：设为系统默认
- `POST /api/llm-configs/{config_id}/test`：连通性测试

### MCP Server（M18）

- `POST /api/mcp-servers`
- `GET /api/mcp-servers`
- `GET /api/mcp-servers/{server_id}`
- `PUT /api/mcp-servers/{server_id}`
- `DELETE /api/mcp-servers/{server_id}`
- `POST /api/mcp-servers/{server_id}/test`：连通性测试
- `GET /api/mcp-servers/{server_id}/tools`：列出可用工具
- `POST /api/mcp-servers/{server_id}/tools/{tool_name}/invoke`：调用工具

### API 工具（M19）

- `POST /api/api-tools`
- `GET /api/api-tools`
- `GET /api/api-tools/{tool_id}`
- `PUT /api/api-tools/{tool_id}`
- `DELETE /api/api-tools/{tool_id}`
- `POST /api/api-tools/{tool_id}/test`：使用已保存配置测试
- `POST /api/api-tools/test-draft`：使用临时草稿配置测试

### Collector（M21）

- `POST /api/collectors`
- `GET /api/collectors`
- `GET /api/collectors/{collector_id}`
- `PUT /api/collectors/{collector_id}`
- `DELETE /api/collectors/{collector_id}`

### 配置管理

- `POST /api/config/import`
- `GET /api/config/export`

### 系统健康检查

- `GET /api/health`

## 技术栈

### 后端框架

- FastAPI
- Uvicorn
- Pydantic v2
- pydantic-settings

### Agent 与编排

- LangGraph
- LangChain Core
- langchain-mcp-adapters
- langmem

### 模型接入

- langchain-openai
- langchain-anthropic
- langchain-google-genai
- langchain-litellm

### 数据层

- SQLAlchemy 2.x
- Alembic
- SQLite
- PostgreSQL

### 工程工具

- uv
- pytest
- pytest-asyncio
- Ruff
- Pyright

## 项目结构

```text
src/neo_stock_team/
├── api/            # FastAPI 路由层
├── db/             # 数据库连接与类型适配
├── engine/         # Agent / Department / Workflow 执行引擎
├── memory/         # 记忆能力扩展预留
├── models/         # SQLAlchemy 模型
├── repositories/   # 数据访问层
├── schemas/        # Pydantic 请求/响应模型
└── tools/          # 本地工具与工具注册表
```

## 当前限制

- 前端页面覆盖 M9 核心管理场景，MCP Server / LLM Config / API Tools / Collector 管理页尚未接入（M16 前端二期）。
- Agent 执行详情视图（工具调用时间线）计划在 M16 中补充。
- Guidance Copilot 当前仅提供编辑页第一版：会话不持久化、创建页暂未接入、响应仍采用普通 `POST -> JSON` 而非流式。
- 生产环境建议切换 PostgreSQL，并在 M14 中接入 Redis 支持多实例 SSE 广播。
- Workflow 运行中途不支持断点恢复，计划在 M11 通过 LangGraph 子图迁移实现。

## 路线图

**一期（已完成）**：M0 项目骨架 → M1 核心模型 → M2 单 Agent → M3 顺序协作 → M4 辩论模式 → M5 DAG 引擎 → M6 运行 API + SSE → M7 可观测性 → M8 错误处理 → M9 前端 → M10 E2E 集成测试

**一期增强（已完成）**：M17 LLM 配置管理 · M18 MCP Server 管理 · M19 API 工具管理 · M21 Workflow Collector

**二期（进行中）**：M11 子图迁移、M12 扩展工作模式、M13 Semantic Memory、M14 Redis 集成、M15 Agent 级可观测性、M16 前端二期、M20 Agent Guidance Copilot

## 相关文档

- `docs/design.md`：系统设计文档
- `docs/dev-plan.md`：里程碑与开发计划
- `docs/tech-stack.md`：技术栈说明

## License

当前仓库未声明开源许可证。如需对外发布，请补充明确的 License 文件。
