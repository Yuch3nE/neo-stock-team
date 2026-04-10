# Neo Stock Team 技术栈

| 属性 | 值 |
|------|-----|
| **日期** | 2026-04-05 |
| **版本** | v2.1（补充 Workflow Collector 一期技术方案） |
| **配套文档** | [设计文档](design.md) |

---

## 目录

1. [总览](#1-总览)
2. [后端](#2-后端)
3. [LLM 编排层](#3-llm-编排层)
4. [LLM 提供商](#4-llm-提供商)
5. [数据库](#5-数据库)
6. [缓存与消息](#6-缓存与消息)
7. [流式输出](#7-流式输出)
8. [前端](#8-前端)
9. [包管理与工具链](#9-包管理与工具链)
10. [部署](#10-部署)
11. [项目结构](#11-项目结构)
12. [核心依赖清单](#12-核心依赖清单)

---

## 1. 总览

```text
┌─────────────────────────────────────────────────────────────┐
│                     Frontend (Next.js)                       │
│              shadcn/ui + Tailwind CSS                        │
│     fetch-based SSE Client ← 流式输出 + 执行事件             │
└──────────────────────┬──────────────────────────────────────┘
                       │ REST API + SSE
┌──────────────────────▼──────────────────────────────────────┐
│                   Backend (FastAPI)                          │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐ │
│  │  REST API     │  │  SSE Stream  │  │  Background Tasks  │ │
│  └──────┬───────┘  └──────┬───────┘  └────────┬───────────┘ │
│         │                 │                    │             │
│  ┌──────▼─────────────────▼────────────────────▼───────────┐ │
│  │     LangGraph (Workflow DAG + Hidden Collector Step)     │ │
│  │    ┌─────────────────────────────────────────────────┐  │ │
│  │    │  LangChain (LLM / Tools / Prompt / Memory)      │  │ │
│  │    └─────────────────────────────────────────────────┘  │ │
│  └─────────────────────────────────────────────────────────┘ │
└──────┬───────────────┬──────────────────────────────────────┘
       │               │
┌──────▼──────┐ ┌──────▼──────┐  ┌─────────────────┐
│  PostgreSQL │ │   SQLite    │  │     Redis       │
│  (生产)     │ │   (开发)    │  │  (二期引入)     │
└─────────────┘ └─────────────┘  └─────────────────┘
```

---

## 2. 后端

| 选项 | 选择 | 说明 |
|------|------|------|
| **语言** | Python 3.12+ | TypedDict 增强、`type` 语句、与 LangGraph 生态契合 |
| **框架** | FastAPI | 原生 async、自动 OpenAPI 文档、SSE 原生支持 |
| **ASGI 服务器** | uvicorn | 开发用 `uvicorn --reload`，生产可换 gunicorn + uvicorn worker |

### 2.1 FastAPI 选择理由

- `StreamingResponse` 直接对接 LangGraph `.astream_events()` 输出 SSE
- Pydantic v2 模型与 LangGraph state schema 复用
- 依赖注入体系适合管理 DB session、LLM client、Redis 连接
- WebSocket 支持保留，二期如需双向通信可平滑引入

---

## 3. LLM 编排层

| 组件 | 版本要求 | 用途 |
|------|---------|------|
| `langgraph` | >= 1.0 | Workflow DAG 编排、`Send()` 并行、reducer、checkpointer、`interrupt()`/`Command` |
| `langchain-core` | >= 1.0 | LLM 抽象、Tool 定义、Prompt Template、Runnable 接口 |
| `langchain-mcp-adapters` | >= 0.1 | MCP Server 工具转为 LangChain Tool，Agent 透明调用 |
| `langmem` | >= 0.0.20 | Agent 记忆（一期 Short Term Memory，二期 Semantic Memory）；注意：包尚在 0.0.x 阶段 |
| `langsmith` | >= 0.2 | 框架层 trace 观测（可选，按需开启） |

### 3.1 checkpointer 策略

| 环境 | checkpointer | 说明 |
|------|-------------|------|
| 开发 | `SqliteSaver` | 零配置，本地文件 |
| 生产 | `AsyncPostgresSaver` | LangGraph 官方 PostgreSQL checkpointer |

### 3.2 Store（langmem 持久化）

| 环境 | store | 说明 |
|------|-------|------|
| 开发 | `InMemoryStore` | 开发阶段无需持久化 |
| 生产 | `AsyncPostgresStore` | 共用 PostgreSQL 实例 |

---

## 4. LLM 提供商

通过 LangChain 统一接口，支持多提供商切换。每个 Agent 可独立配置模型。

| 提供商 | 包 | 接入方式 | 典型模型 | 定位 |
|--------|-----|---------|---------|------|
| **OpenAI** | `langchain-openai` | 原生 | GPT-4o / GPT-4.1 | 主力模型，工具调用稳定 |
| **Anthropic** | `langchain-anthropic` | 原生 | Claude 4 Sonnet / Opus | 长上下文、深度推理 |
| **DeepSeek** | `langchain-openai` | OpenAI 兼容（`base_url` 配置） | DeepSeek-V3 / R1 | 国内可用，性价比高 |
| **千问（DashScope）** | `langchain-openai` | OpenAI 兼容（DashScope 兼容模式） | Qwen-Max / Qwen-Plus | 国内可用，长上下文 |
| **Gemini** | `langchain-google-genai` | 原生 | Gemini 2.0 Flash / Pro | 多模态、长上下文 |
| **OpenAI 兼容（通用）** | `langchain-openai` | 用户自配 `base_url` | 自定义 | 万能后备（ollama、vLLM、one-api 等） |
| **LiteLLM** | `langchain-litellm` | LiteLLM 统一网关 | 100+ 模型（`provider/model` 格式） | 多模型路由、Fallback、负载均衡 |

> DeepSeek 和千问（DashScope）均走 OpenAI 兼容接口，不引入额外 SDK，减少依赖。
> DashScope 兼容模式地址：`https://dashscope.aliyuncs.com/compatible-mode/v1`。
> LiteLLM 提供统一接口接入 100+ LLM 提供商，适合需要灵活切换模型或配置 Fallback/负载均衡的场景。

### 4.1 Provider 注册表设计

```python
from enum import StrEnum

class LLMProvider(StrEnum):
    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    DEEPSEEK = "deepseek"
    DASHSCOPE = "dashscope"
    GEMINI = "gemini"
    OPENAI_COMPATIBLE = "openai_compatible"
    LITELLM = "litellm"

class ProviderConfig(TypedDict, total=False):
    package: str                       # 依赖包名
    chat_class: str                    # ChatModel 类名
    default_base_url: str | None       # 默认 API 地址（OpenAI 兼容类 provider）
    default_api_key_env: str           # 默认环境变量名
    supports_tool_calling: bool        # 是否支持原生 function calling（默认 True）

PROVIDER_REGISTRY: dict[LLMProvider, ProviderConfig] = {
    LLMProvider.OPENAI: ProviderConfig(
        package="langchain-openai",
        chat_class="ChatOpenAI",
        default_api_key_env="OPENAI_API_KEY",
    ),
    LLMProvider.ANTHROPIC: ProviderConfig(
        package="langchain-anthropic",
        chat_class="ChatAnthropic",
        default_api_key_env="ANTHROPIC_API_KEY",
    ),
    LLMProvider.DEEPSEEK: ProviderConfig(
        package="langchain-openai",
        chat_class="ChatOpenAI",
        default_base_url="https://api.deepseek.com/v1",
        default_api_key_env="DEEPSEEK_API_KEY",
    ),
    LLMProvider.DASHSCOPE: ProviderConfig(
        package="langchain-openai",
        chat_class="ChatOpenAI",
        default_base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        default_api_key_env="DASHSCOPE_API_KEY",
    ),
    LLMProvider.GEMINI: ProviderConfig(
        package="langchain-google-genai",
        chat_class="ChatGoogleGenerativeAI",
        default_api_key_env="GOOGLE_API_KEY",
    ),
    LLMProvider.OPENAI_COMPATIBLE: ProviderConfig(
        package="langchain-openai",
        chat_class="ChatOpenAI",
        # base_url 必须由用户在 Agent 配置中提供
    ),
    LLMProvider.LITELLM: ProviderConfig(
        package="langchain-litellm",
        chat_class="ChatLiteLLM",
        default_api_key_env="LITELLM_API_KEY",
        # model 使用 LiteLLM 命名格式：provider/model（如 openai/gpt-4o、anthropic/claude-3-opus）
        # 可选配置 ChatLiteLLMRouter 实现 fallback 和负载均衡
    ),
}
```

### 4.2 模型配置策略

```python
# Agent 级模型配置示例
model_config = {
    "provider": "openai",
    "model": "gpt-4o",
    "temperature": 0.3,
    "max_tokens": 4096,
}

# OpenAI 兼容示例（如 ollama）
model_config = {
    "provider": "openai_compatible",
    "model": "llama3",
    "base_url": "http://localhost:11434/v1",
    "api_key_env": "OLLAMA_API_KEY",
}
```

> Agent 创建时选择模型，运行时从配置快照读取，不支持运行中切换。

---

## 5. 数据库

### 5.1 主数据库

| 环境 | 数据库 | 说明 |
|------|-------|------|
| 开发 | SQLite | 零配置，`aiosqlite` 异步驱动 |
| 生产 | PostgreSQL 16+ | JSONB 存储 payload、`asyncpg` 异步驱动 |

### 5.2 ORM 与迁移

| 组件 | 版本 | 说明 |
|------|------|------|
| SQLAlchemy | 2.0+ | 声明式模型 + async session |
| Alembic | 1.13+ | schema 迁移，支持 async |

### 5.3 PostgreSQL JSONB 与 SQLite JSON 兼容

通过自定义 SQLAlchemy 类型适配器，PG 自动使用 JSONB，SQLite 使用 JSON（TEXT 底层）：

```python
# db/types.py
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

class JSONType(sa.types.TypeDecorator):
    """PG 用 JSONB，SQLite 用 JSON (TEXT 存储)"""
    impl = sa.types.JSON
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(JSONB)
        return dialect.type_descriptor(sa.types.JSON())
```

**兼容策略**：

| PG JSONB 特性 | SQLite 兼容方案 | 说明 |
|---------------|----------------|------|
| JSONB 列存储 | `JSON` 类型（TEXT 底层） | `JSONType` 适配器自动切换 |
| `->>` JSON 路径查询 | SQLAlchemy `JSON` 类型的 `[]` 操作符 | SQLAlchemy 根据方言自动翻译 |
| GIN 索引 | 不建（开发环境数据量小） | 迁移脚本中用 `if dialect == 'postgresql'` 条件判断 |
| `@>` containment 查询 | 应用层过滤 | 复杂 JSON 查询封装到 repository 层，按方言切换 |

**设计约束**：

- 常用过滤字段提升为独立列（如 `work_mode`、`status`），JSON 列只存复杂配置
- Repository 层封装方言差异查询，不暴露到业务层
- SQLite 不是阉割版，所有业务功能在 SQLite 上必须可用
- Alembic 迁移脚本中 PG 专属索引用 `if bind.dialect.name == 'postgresql'` 条件判断

### 5.4 业务表（来自设计文档第 16、21 章）

| 表 | 阶段 | 说明 |
|----|------|------|
| `users` | 一期 | 用户表（账号、密码哈希、角色 admin/member） |
| `agents` | 一期 | Agent 定义（名称、角色、prompt、模型配置），含 `owner_id` FK |
| `collectors` | 一期增强 | Collector 定义（guidance_prompt、模型配置、工具池、专属工具），含 `owner_id` FK |
| `departments` | 一期 | Department 定义（成员、work_mode、manager），含 `owner_id` FK |
| `workflows` | 一期 | Workflow 定义（steps、topology、参数、可选 `collector_id`），含 `owner_id` FK |
| `workflow_runs` | 一期 | 运行记录 + config_snapshot，含 `user_id` FK（发起者） |
| `step_runs` | 一期增强 | step 级执行快照：`department_id`（真实 id 或合成 `__auto_dept_{agent_id}`）+ `agent_id`（`agent:` step 可溯源）+ `collector_id`（隐藏 `__collector__` 可溯源） |
| `result_docs` | 一期增强 | 运行期产出物：`final_result` / `data_attachment` / `agent_output`，`source_type/source_id` 标识产出来源，新增 `collector` 来源 |
| `agent_runs` | 二期 | Agent 级执行详情 |
| `observability_events` | 一期 | 结构化业务事件日志 |
| `llm_configs` | 二期 | LLM 模型配置（provider、model、API Key 加密、参数），供 Agent 引用 |
| `mcp_servers` | 二期 | MCP Server 注册信息（transport、地址、已发现工具快照），供 Agent 引用 |
| `api_tools` | 二期 | API 工具定义（HTTP 模板、参数 Schema、认证），运行时包装为 BaseTool |

### 5.5 开发/生产切换

通过环境变量控制：

```bash
# 开发
DATABASE_URL=sqlite+aiosqlite:///./dev.db

# 生产
DATABASE_URL=postgresql+asyncpg://user:pass@host:5432/neo_stock
```

---

## 6. 缓存与消息

一期不引入额外中间件，二期按需引入 Redis。

### 6.1 一期方案

| 需求 | 方案 |
|------|------|
| SSE 广播 | 进程内 `asyncio.Queue` / `broadcast` 模式（单实例足够） |
| 认证 | 账密登录 + JWT 无状态 token（access_token 30min + refresh_token 7d） |
| 授权 | Admin/Member 双角色，Member 只能操作自己的资源，Admin 可管理所有 |
| Rate Limit | 进程内滑动窗口计数器 |

### 6.2 二期引入 Redis

触发条件（满足任一）：
- 后端需要多实例部署（SSE 事件需跨实例同步）
- 需要分布式 rate limit
- 需要共享会话或缓存层

| 场景 | 说明 |
|------|------|
| SSE 广播中继 | 多 worker 实例时通过 Redis Pub/Sub 同步事件 |
| Rate Limit | LLM API 调用分布式限流 |
| 任务状态缓存 | Workflow 运行状态快查（避免频繁 DB 查询） |

---

## 7. 流式输出

采用 **SSE（Server-Sent Events）** 作为流式输出通道。

### 7.1 SSE vs WebSocket

| 维度 | SSE | WebSocket |
|------|-----|-----------|
| 方向 | 服务端 → 客户端（单向） | 双向 |
| 协议 | HTTP | 独立协议 |
| 自动重连 | 浏览器原生支持 | 需手动实现 |
| 复杂度 | 低 | 中 |
| 适用场景 | LLM 流式输出、执行进度推送 | 实时聊天、协同编辑 |

当前系统流式需求全部是服务端→客户端单向推送（LLM streaming delta、执行事件、进度通知），SSE 完全满足。HITL 审批等用户操作通过 REST API 完成。

### 7.2 实现方式

执行与 SSE 订阅**完全解耦**（详见设计文档第 14 章运行生命周期）：

```python
# POST /run — 创建记录并启动后台任务
@app.post("/api/workflows/{workflow_id}/run")
async def run_workflow(workflow_id: str, body: RunRequest):
    workflow_run_id = new_uuid()
    run = await create_workflow_run(
        id=workflow_run_id,
        workflow_id=workflow_id,
        user_input=body.user_input,
        thread_id=workflow_run_id,
    )
    asyncio.create_task(
        execute_workflow(workflow_run_id, workflow_id, body.user_input)
    )
    return {"workflow_run_id": run.id}

# GET /stream — 订阅已有事件总线（不启动执行）
@app.get("/api/workflows/runs/{workflow_run_id}/stream")
async def stream_workflow(workflow_run_id: str, last_seq: int = 0):
    async def event_generator():
        # ① register() 是同步方法，立即注册队列开始缓冲——必须在 replay 之前
        q = event_bus.register(workflow_run_id)
        try:
            # ② 回放历史（seq > last_seq）
            async for event in replay_history(workflow_run_id, after_seq=last_seq):
                yield f"id: {event['seq']}\ndata: {json.dumps(event)}\n\n"
            # ③ drain 实时缓冲，客户端按 seq 去重
            async for event in event_bus.consume(q):
                yield f"id: {event['seq']}\ndata: {json.dumps(event)}\n\n"
        finally:
            event_bus.unregister(workflow_run_id, q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )
```

一期命名约定保持和实现一致：`workflow_id` 是 Workflow 配置实体 ID，`workflow_run_id` 是运行记录主键，同时也是 executor、SSE 和 `thread_id` 侧共用的运行标识。

### 7.3 前端消费

```typescript
import { fetchEventSource } from "@microsoft/fetch-event-source";

const ctrl = new AbortController();
let maxSeq = 0; // 客户端去重 fence

await fetchEventSource(`/api/workflows/runs/${workflowRunId}/stream?last_seq=${maxSeq}`, {
  method: "GET",
  headers: {
    Authorization: `Bearer ${accessToken}`,
    Accept: "text/event-stream",
  },
  signal: ctrl.signal,
  onmessage(event) {
    const data = JSON.parse(event.data);
    const seq = Number(event.id);
    if (seq <= maxSeq) return; // 去重
    maxSeq = seq;
    // 根据 event type 分发到对应 UI 组件
  },
  onerror(err) {
    console.error("SSE stream error", err);
  },
});
```

> 一期前端**不使用浏览器原生 `EventSource`**。原因是原生 API 无法自定义
> `Authorization` 请求头，而系统一期统一走 `Authorization: Bearer <access_token>`
> 鉴权方案。前端采用 fetch-based SSE 客户端库
> `@microsoft/fetch-event-source` 发起订阅请求。

### 7.4 事件类型映射

SSE 事件对应设计文档 **§16.2 管道 A** 定义的实时事件全集（含部分仅推流、不落库的高频事件，如 `agent.streaming_delta`）：

| SSE event type | 来源 |
|---------------|------|
| `workflow.step_changed` | LangGraph 节点切换 |
| `department.phase_changed` | Department 内部阶段变化 |
| `agent.streaming_delta` | LLM `stream()` token |
| `agent.tool_calling` | 准备调用工具 |
| `doc.final_result.completed` | final_result 生成完成 |

---

## 8. 前端

| 选项 | 选择 | 说明 |
|------|------|------|
| **框架** | Next.js 16+ (App Router) | SSR + API Routes + 流式渲染支持 |
| **UI 库** | shadcn/ui | 基于 Radix UI，高度可定制，Tailwind 原生 |
| **样式** | Tailwind CSS 4 | 原子化 CSS，与 shadcn/ui 配套 |
| **状态管理** | Zustand | 轻量、适合流式状态更新 |
| **请求** | TanStack Query (React Query) | 数据获取/缓存/失效管理 |
| **图表** | Recharts 或 Tremor | 股票数据可视化 |
| **DAG 可视化** | @xyflow/react | Workflow DAG 编辑与执行展示（ReactFlow v12 新包名） |

### 8.1 关键页面（对应设计文档第 15 章用户主线）

| 页面 | 功能 | 阶段 |
|------|------|------|
| Agent 管理 | 创建/编辑/配置 Agent | 一期 |
| Collector 管理 | 创建/编辑前置 Collector，配置 guidance_prompt 与工具池 | 一期增强 |
| Department 管理 | 组建 Department，配置成员与 work_mode | 一期 |
| Workflow 编辑器 | DAG 拖拽构建 Workflow，并可选挂载 Collector | 一期 |
| Workflow 运行 | 流式输出 + 执行进度（SSE） | 一期 |
| 报告查看 | final_result + data_attachments 展示 | 一期 |
| Agent 执行详情 | 输入摘要、工具调用、输出 | 二期 |
| Model 管理 | LLM 配置 CRUD + 连通性测试，Agent 创建时下拉选择 | 二期 |
| MCP 管理 | MCP Server 注册 + 测试 + 工具发现 + 单工具调试 | 二期 |
| Tools 管理 | API 工具 CRUD + 参数模板 + 测试调用 | 二期 |

---

## 9. 包管理与工具链

| 工具 | 用途 |
|------|------|
| **uv** | Python 包管理 + 虚拟环境（`uv run`、`uv sync`） |
| **Ruff** | 代码格式化 + lint（替代 black + flake8 + isort） |
| **pyright** | 类型检查 |
| **pytest** | 测试框架 |
| **pnpm** | 前端包管理（Next.js） |
| **Biome** 或 **ESLint + Prettier** | 前端 lint + 格式化 |

### 9.1 uv 配置

```toml
# pyproject.toml
[project]
name = "neo-stock-team"
requires-python = ">=3.12"

[tool.uv]
cache-dir = "/tmp/uv-cache"
```

---

## 10. 部署

### 10.1 一期（CLI 运行）

```bash
# 后端
uv run uvicorn neo_stock_team.main:app --host 0.0.0.0 --port 53001

# 前端
pnpm --prefix frontend dev
```

### 10.2 后期（systemd 或 Docker Compose）

后端服务用 systemd unit 管理，或整体切换到 Docker Compose：

```yaml
# docker-compose.yml（后期参考）
services:
  backend:
    build: .
    ports: ["53001:53001"]
    depends_on: [postgres, redis]

  frontend:
    build: ./frontend
    ports: ["53000:53000"]

  postgres:
    image: postgres:16
    volumes: [pgdata:/var/lib/postgresql/data]

  redis:
    image: redis:7-alpine

volumes:
  pgdata:
```

---

## 11. 项目结构

```text
neo_stock_team/
├── pyproject.toml                  # Python 项目配置 + 依赖
├── uv.lock                         # uv 锁定文件
├── alembic.ini                     # 数据库迁移配置
├── alembic/                        # 迁移脚本
│   └── versions/
├── configs/                        # YAML 配置示例
│   └── examples/
│       └── stock_analysis.yaml     # 示例 Workflow 配置
├── src/
│   └── neo_stock_team/
│       ├── __init__.py
│       ├── main.py                 # FastAPI 入口
│       ├── config.py               # 配置管理（环境变量）
│       ├── cli.py                  # CLI 入口（import/export YAML）
│       ├── api/                    # REST API 路由
│       │   ├── auth.py             # 认证端点（register / login / refresh / me）
│       │   ├── deps.py             # 依赖注入（get_current_user / require_admin）
│       │   ├── agents.py
│       │   ├── collectors.py       # Collector CRUD + Workflow 挂载选择（一期增强）
│       │   ├── departments.py
│       │   ├── workflows.py
│       │   ├── runs.py             # Workflow 运行端点（create run / get run / list runs）
│       │   ├── config_io.py        # YAML import/export 端点
│       │   ├── streams.py          # SSE 流式端点
│       │   ├── llm_configs.py      # LLM 配置 CRUD + 连通性测试（二期）
│       │   ├── mcp_servers.py      # MCP Server CRUD + 测试 + 工具调试（二期）
│       │   └── api_tools.py        # API 工具 CRUD + 测试调用（二期）
│       ├── models/                 # SQLAlchemy ORM 模型（每个领域实体一个文件）
│       │   ├── user.py             # User（账号 + 角色）
│       │   ├── agent.py            # Agent 定义
│       │   ├── collector.py        # Collector 定义（一期增强）
│       │   ├── department.py       # Department 定义
│       │   ├── workflow.py         # Workflow 定义
│       │   ├── run.py              # WorkflowRun + StepRun（运行记录）
│       │   ├── result.py           # ResultDoc（产出物）
│       │   ├── observability.py    # ObservabilityEvent（结构化事件日志）
│       │   ├── llm_config.py       # LLMConfig（LLM 模型配置，二期）
│       │   ├── mcp_server.py       # MCPServer（MCP 注册信息，二期）
│       │   └── api_tool.py         # APITool（API 工具定义，二期）
│       ├── repositories/           # 数据访问层（封装 DB 查询 + 方言差异，不暴露到业务层）
│       │   ├── agent.py
│       │   ├── collector.py
│       │   ├── department.py
│       │   ├── workflow.py
│       │   ├── run.py
│       │   ├── result.py
│       │   ├── llm_config.py       # LLM 配置 CRUD + 引用检查（二期）
│       │   ├── mcp_server.py       # MCP Server CRUD + 引用检查（二期）
│       │   └── api_tool.py         # API 工具 CRUD + 引用检查（二期）
│       ├── schemas/                # Pydantic 请求/响应模型 + YAML schema
│       │   ├── collector.py        # CollectorCreate / CollectorUpdate / CollectorResponse（一期增强）
│       │   └── ...
│       ├── engine/                 # 核心执行引擎
│       │   ├── graph.py            # LangGraph Workflow DAG 构建
│       │   ├── collector.py        # Collector prompt 组装 + 隐藏首节点执行（一期增强）
│       │   ├── department.py       # Department 执行逻辑
│       │   ├── agent.py            # 自实现 ReAct Agent 执行器
│       │   ├── llm.py              # LLM Provider 注册表 + 工厂
│       │   ├── work_modes/         # WorkMode 实现
│       │   │   ├── __init__.py     # WORK_MODE_REGISTRY
│       │   │   ├── base.py         # WorkMode 接口
│       │   │   ├── sequential.py
│       │   │   └── debate.py
│       │   ├── state.py            # WorkflowState 定义
│       │   └── context.py          # 上下文构建辅助
│       ├── tools/                  # Agent 可用工具
│       │   ├── registry.py         # 工具注册表（本地 + MCP + API 统一解析）
│       │   ├── base.py             # @data_source_tool 装饰器
│       │   ├── mcp_manager.py      # MCP Server 连接/测试/工具发现/单工具调试（二期）
│       │   └── api_wrapper.py      # API 工具运行时包装 DynamicAPITool + 参数模板 + SSRF 防护（二期）
│       ├── memory/                 # langmem 集成
│       │   └── store.py            # Store 工厂（InMemoryStore / AsyncPostgresStore）
│       └── db/                     # 数据库连接 + session
│           ├── session.py          # async engine + session factory
│           └── types.py            # JSONType 适配器（PG JSONB / SQLite JSON）
├── tests/
├── frontend/                       # Next.js 前端
│   ├── package.json
│   ├── src/
│   │   ├── app/                    # App Router 页面
│   │   ├── components/             # UI 组件
│   │   │   ├── collectors/         # Collector 管理组件（一期增强）
│   │   │   ├── models/             # Model 管理组件（二期）
│   │   │   ├── mcp/                # MCP 管理组件（二期）
│   │   │   └── tools/              # Tools 管理组件（二期）
│   │   ├── hooks/                  # SSE（fetch-event-source）+ 数据 hooks
│   │   └── stores/                 # Zustand 状态
│   └── ...
└── docs/
    ├── design.md                   # 设计文档
    ├── dev-plan.md                 # 开发计划
    └── tech-stack.md               # 本文档
```

---

## 12. 核心依赖清单

### 后端（Python）

```toml
[project]
dependencies = [
    # 框架
    "fastapi>=0.115",
    "uvicorn[standard]>=0.34",

    # LLM 编排
    "langgraph>=1.0",
    "langchain-core>=1.0",
    "langchain-mcp-adapters>=0.1",  # MCP Server 工具适配
    "langmem>=0.0.20",              # 注意：包尚在 0.0.x 阶段，最新 0.0.30

    # LLM 提供商
    "langchain-openai>=1.0",        # OpenAI + DeepSeek + DashScope + OpenAI 兼容
    "langchain-anthropic>=1.0",     # Anthropic Claude
    "langchain-google-genai>=2.0",  # Google Gemini
    "langchain-litellm>=0.3",       # LiteLLM 统一接口（100+ 模型）

    # 数据库
    "sqlalchemy[asyncio]>=2.0",
    "alembic>=1.13",
    "aiosqlite>=0.20",             # 开发环境
    "asyncpg>=0.30",               # 生产环境

    # checkpointer
    "langgraph-checkpoint-sqlite>=2.0",   # 开发环境
    "langgraph-checkpoint-postgres>=2.0", # 生产环境

    # 缓存（二期引入）
    # "redis[hiredis]>=5.0",

    # 工具
    "httpx>=0.27",                  # 异步 HTTP 客户端（Agent 工具）
    "pydantic>=2.9",
    "pydantic-settings>=2.6",      # 配置管理
    "pyyaml>=6.0",                 # YAML 配置解析

    # 认证授权
    "python-jose[cryptography]>=3.3",  # JWT 签发/验证
    "passlib[bcrypt]>=1.7",            # 密码哈希

    # 加密（二期，API Key 加密存储）
    "cryptography>=44.0",              # AES-256-GCM 加密 API Key（python-jose 已间接依赖）

    # 可选
    # "langsmith>=0.2",             # trace 观测
]

[dependency-groups]
dev = [
    "pytest>=8.0",
    "pytest-asyncio>=0.24",
    "ruff>=0.8",
    "pyright>=1.1",
]
```

### 前端（Node.js）

```json
{
  "dependencies": {
    "@microsoft/fetch-event-source": "^2",
    "next": "^16",
    "react": "^19",
    "react-dom": "^19",
    "@tanstack/react-query": "^5",
    "zustand": "^5",
    "@xyflow/react": "^12",
    "recharts": "^3",
    "tailwindcss": "^4",
    "class-variance-authority": "^0.7",
    "clsx": "^2",
    "tailwind-merge": "^2"
  }
}
```

> shadcn/ui 组件通过 CLI 按需安装（`npx shadcn@latest add button dialog ...`），不作为整体依赖。
