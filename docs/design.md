# Neo Stock Team 设计文档

| 属性 | 值 |
|------|-----|
| **日期** | 2026-04-05 |
| **版本** | v5.2（补充 Workflow Collector 一期设计） |
| **定位** | 面向股票市场分析的 Agent 协作平台 |

用户可以创建专业分析师 Agent 和前置 Collector，将多个 Agent 组织为 Department，再通过 Workflow 串联多个 Department 或 Agent，形成自己的研究流水线。

---

## 目录

1. [设计目标](#1-设计目标)
2. [核心设计原则](#2-核心设计原则)
3. [用户可见模型](#3-用户可见模型)
4. [Department 工作方式](#4-department-工作方式)
5. [Department 结果体系](#5-department-结果体系)
6. [Workflow 编排与执行](#6-workflow-编排与执行)
7. [WorkflowState 设计](#7-workflowstate-设计)
8. [上游结果流转规则](#8-上游结果流转规则)
9. [上下文管理](#9-上下文管理)
10. [记忆能力规划](#10-记忆能力规划)
11. [Agent 执行模型](#11-agent-执行模型)
12. [YAML 配置体系](#12-yaml-配置体系)
13. [整体执行链](#13-整体执行链)
14. [运行生命周期](#14-运行生命周期)
15. [用户主线与产品流程](#15-用户主线与产品流程)
16. [可观测性设计](#16-可观测性设计)
17. [错误处理与重试策略](#17-错误处理与重试策略)
18. [实现阶段规划](#18-实现阶段规划)
19. [设计优势与明确不做的事](#19-设计优势与明确不做的事)
20. [结论](#20-结论)
21. [认证授权与资源归属](#21-认证授权与资源归属)
22. [资源管理体系](#22-资源管理体系)

---

## 1. 设计目标

核心目标：

> 让用户像搭建研究团队一样，搭建自己的股票分析流水线。

不追求做成通用 Agent 操作系统，也不追求让用户理解底层 graph、状态机和执行器。聚焦以下 5 件事：

1. 用户可以创建专业分析师 Agent
2. 用户可以创建前置 Collector，作为 Workflow 的数据准备器
3. 用户可以把多个 Agent 组织成 Department
4. 用户可以用 Collector、Department 或单个 Agent 组成 Workflow
5. Collector 与 Department 的结果可以稳定流转给下游消费

---

## 2. 核心设计原则

### 2.1 用户模型简单

对用户只暴露 `Agent`、`Collector`、`Department`、`Workflow`。

不需要直接面对节点、边、调度器、状态机等底层概念。

### 2.2 Department 是协作单元

`Department` 表达的是一组 Agent 如何协作、谁负责收口、最终对外交付什么。

它不是企业组织树，不承载行政层级。

### 2.3 简单串行是正式工作方式

几个 Agent 或 Department 串行工作必须天然成立，不是降级路径。

### 2.4 内部复杂，对外简单

Department 内部可以有复杂协作，但对外必须通过稳定的结果包交付。下游默认消费 Department 的对外发布结果，不消费内部过程。

### 2.5 Workflow 只管流转

Workflow 的职责是编排顺序、组织上游结果流转、保存完整状态。不应打穿上游 Department 的内部过程。

### 2.6 复用 LangGraph 已有能力

系统构建在 `LangGraph` 之上，直接复用以下能力，不另建平行机制：

| 能力领域 | 复用方式 |
|---------|---------|
| 运行编排 | `StateGraph` / DAG |
| 状态持久化 | `checkpointer` + `thread_id` |
| 历史回放 | `get_state_history` |
| 人工审批 | `interrupt()` / `Command(resume=...)` |
| 流式事件 | `stream` / `stream_events` |

### 2.7 LLM 输出默认流式

所有由 LLM 生成的输出默认采用流式输出，包括：

- Department 成员 Agent 的执行输出
- manager 收口阶段的输出
- `final_result` 整理输出
- 单人 Department 的 Agent 输出

这意味着输出面向实时展示与渐进更新，UI 不只展示最终文档，也应支持展示进行中的状态。

### 2.8 数据采集与分析分离（推荐实践）

推荐（但不强制）在 Workflow 前置 `Collector`，将原始数据搜集独立于分析归纳过程。原因：

- 防止 LLM 总结时丢失关键数据和细节
- 原始数据独立存在，不会在分析过程中被压缩
- 基础工具优先在 Collector 阶段消耗，减少后续节点乱调用工具
- 下游 Department 都能直接引用原始数据

### 2.9 错误处理分层负责

> 错误分层处理，每层独立重试，不做无限重试循环。

具体策略见第 17 章。

### 2.10 配置即代码

> Agent / Collector / Department / Workflow 配置支持 YAML 文件描述，可版本管理、分享、批量导入。

YAML 是配置的标准交换格式。数据库是运行时唯一数据源。两者通过 import/export 桥接，不存在"有的从 YAML 读、有的从 DB 读"的分歧。详见第 12 章。

### 2.11 Agent 工具能力多源统一

> Agent 可用的工具来源包括本地 Tool、MCP Server、Skill Pack，运行时统一解析为工具列表。

Agent 不感知工具来源差异，只需正常调用工具。工具来源在配置层声明，运行时由系统解析。详见 3.1 节。

### 2.12 多用户资源隔离

> 所有资源（Agent、Department、Workflow）归属创建者，Member 只可操作自己的资源，Admin 可管理所有资源。

系统从一期开始支持多用户。认证采用账密登录 + JWT 无状态令牌，授权采用简单双角色（Admin / Member）。详见第 21 章。

---

## 3. 用户可见模型

### 3.1 Agent

`Agent` 是最小的专业分析单元，对应一个专业分析师。定义包括：

- 身份与专长
- 可用工具来源（tool_sources）
- 系统提示词
- 输出倾向
- 模型配置

典型角色：基本面研究员、市场研究员、事件研究员、风险研究员、研究经理、数据搜集员。

#### 3.1.1 工具来源体系（tool_sources）

Agent 的工具能力通过 `tool_sources` 声明，支持三种来源：

| 来源类型 | 说明 | 阶段 |
|---------|------|------|
| **local** | 本地 Python 函数，注册到工具注册表 | 一期 |
| **mcp** | 远程 MCP Server，通过 `langchain-mcp-adapters` 转为 LangChain Tool | 一期 |
| **skill** | 能力包 = 一组 tools + 额外 prompt 片段，按 skill_id 引用 | 二期 |

```python
ToolSource = LocalTool | MCPServer | SkillPack

class LocalTool(TypedDict):
    type: Literal["local"]
    name: str                          # 工具注册表中的名称

class MCPServer(TypedDict):
    type: Literal["mcp"]
    uri: str                           # MCP Server 地址
    tools: list[str] | None            # None = 该 server 所有工具

class SkillPack(TypedDict):            # 二期
    type: Literal["skill"]
    skill_id: str                      # 引用已注册的 Skill
```

**运行时解析**：所有 `tool_sources` 统一解析为 `list[BaseTool]`，Agent 执行器不感知来源差异。

**MCP 连接生命周期**：绑定到 Workflow 运行（启动时连接，结束后断开）。

**Skill Pack 展开**（二期）：`skill_id` → 查询 Skill 定义 → 展开为 tools 列表 + 额外 system prompt 片段注入 Agent 的系统提示词。

#### 3.1.2 工具标记协议

工具函数可通过装饰器标记其返回值为结构化数据，系统自动收集为 `data_attachments`：

```python
from neo_stock_team.tools.base import data_source_tool

@data_source_tool(data_type="table", title="历史行情")
def get_stock_history(symbol: str, days: int = 90) -> str:
    \"\"\"获取股票历史行情数据\"\"\"
    ...
```

标记后的工具具有 `is_data_source = True` 和 `data_type` 属性，Agent 执行器在工具调用循环中自动识别并收集。

#### 3.1.3 模型配置

每个 Agent 独立配置模型，运行时从配置快照读取：

```python
class ModelConfig(TypedDict, total=False):
    provider: str              # "openai" | "anthropic" | "deepseek" | "dashscope" | "gemini" | "litellm" | "openai_compatible"
    model: str                 # 模型名称，如 "gpt-4o"、"claude-4-sonnet"、"qwen-max"；litellm 时用 LiteLLM 命名格式
    temperature: float         # 默认 0.3
    max_tokens: int            # 默认 4096
    base_url: str | None       # openai_compatible 必填，其他可选覆盖
    api_key_env: str | None    # 环境变量名，如 "DASHSCOPE_API_KEY"
```

支持的 LLM 提供商：

| 提供商 | provider 值 | 接入方式 | 阶段 |
|--------|------------|---------|------|
| OpenAI | `openai` | 原生 `langchain-openai` | 一期 |
| Anthropic | `anthropic` | 原生 `langchain-anthropic` | 一期 |
| DeepSeek | `deepseek` | OpenAI 兼容接口 | 一期 |
| 千问（DashScope） | `dashscope` | OpenAI 兼容接口（DashScope 兼容模式） | 一期 |
| Gemini | `gemini` | 原生 `langchain-google-genai` | 一期 |
| **LiteLLM** | `litellm` | `langchain-litellm`（`ChatLiteLLM`），统一调用 100+ 模型 | 一期 |
| OpenAI 兼容（通用） | `openai_compatible` | 用户自配 `base_url` + `api_key`（ollama、vLLM、one-api 等） | 一期 |

> DeepSeek 和千问均走 OpenAI 兼容接口，不引入额外 SDK，减少依赖。
> `openai_compatible` 是万能后备，支持任何兼容 OpenAI API 的服务。

#### 3.1.4 LiteLLM 统一接口

`litellm` provider 通过 `langchain-litellm` 包的 `ChatLiteLLM` 接入，提供 100+ 模型的统一调用能力：

```python
# LiteLLM 模型配置示例
ModelConfig(
    provider="litellm",
    model="anthropic/claude-3-opus",  # LiteLLM 命名格式: provider/model
)

ModelConfig(
    provider="litellm",
    model="bedrock/claude-3-sonnet",  # AWS Bedrock 上的 Claude
)

ModelConfig(
    provider="litellm",
    model="vertex_ai/gemini-pro",     # Google Vertex AI
)
```

**与原生 provider 的关系**：

| 维度 | 原生 provider（openai/anthropic 等） | LiteLLM provider |
|------|--------------------------------------|-------------------|
| 连接方式 | 直接调用各厂商 SDK | 通过 LiteLLM 统一路由 |
| 依赖 | 各自的 `langchain-*` 包 | `langchain-litellm` + `litellm` |
| 模型范围 | 单个厂商 | 100+ 模型 |
| 适用场景 | 追求最小依赖、直连控制 | 需要广泛模型支持、统一接口 |
| Fallback/Router | 不内置 | `ChatLiteLLMRouter` 内置 retry + fallback + 负载均衡 |

**选择建议**：
- 主力模型（OpenAI、Anthropic）建议使用原生 provider，减少中间层
- 需要使用 AWS Bedrock、Azure OpenAI、Vertex AI 等云平台托管模型时，使用 `litellm`
- 需要跨 provider fallback（如 OpenAI 超时自动切到 Anthropic）时，使用 `ChatLiteLLMRouter`

#### 3.1.5 工具调用能力差异处理

不同模型对 function calling 的支持程度不同。Provider 注册表中标注各 provider 的工具调用能力：

```python
class ProviderConfig(TypedDict, total=False):
    package: str                       # 依赖包名
    chat_class: str                    # ChatModel 类名
    default_base_url: str | None       # 默认 API 地址
    supports_tool_calling: bool        # 是否支持原生 function calling（默认 True）
```

对于不支持 function calling 的模型（如某些小模型通过 `openai_compatible` 接入），系统降级为 prompt 描述工具 schema + JSON 输出解析。

#### 3.1.6 `guidance_prompt` 与 Guidance Copilot（二期）

`guidance_prompt` 用于补充 Agent 在具体业务场景下的执行准则，不替代 `system_prompt` 的身份设定。两者分工如下：

| 字段 | 作用 |
|------|------|
| `system_prompt` | 定义身份、能力边界、通用行为原则 |
| `guidance_prompt` | 定义当前业务场景下的工作指导、输出要求、风险约束、协作要求 |

典型写入内容包括：

- 重点关注哪些数据与信号
- 结论应该保守还是激进
- 如何使用上游 Department 结果
- 必须包含哪些风险提示或引用要求
- 禁止做哪些推断或越权判断

为降低用户手写 prompt 的门槛，二期在 **Agent 编辑页** 增加 `Guidance Copilot`：

- 页面采用左右分栏：左侧编辑表单，右侧固定聊天栏
- Copilot 使用 **独立模型选择**，通过 `llm_config_id` 指定，不影响 Agent 自身运行模型
- 聊天记录仅在**本次编辑会话**中保留，刷新页面或离开后失效，不写入数据库
- 每轮对话返回两部分：`assistant_message`（正常回复）和 `candidate_guidance_prompt`（候选草稿）
- 用户点击“应用到 Guidance Prompt”后，候选草稿才写回左侧表单；系统**不自动覆盖**用户已有内容

第一阶段只在编辑页提供该能力，创建页仍保持轻量表单；待交互成熟后，再评估是否扩展到创建页。

### 3.2 Collector

`Collector` 是用户可创建的前置数据准备器，专用于 Workflow 执行前的数据收集、基础工具消耗和结果整理。

它与 `Agent` 的区别是：

- **定位不同** — Collector 只负责采集和整理，不负责业务分析与结论生成
- **挂载方式不同** — Collector 绑定在 Workflow 级别，不作为普通 step 参与 DAG 编排
- **工具策略不同** — Collector 的工具池由用户显式选择，可额外声明“Collector 专属工具”
- **运行结果不同** — Collector 以 `data_attachments` 为主产物，`final_result` 只承担摘要职责

最小配置示例：

```yaml
collectors:
  - id: market_collector
    name: 市场预采集器
    description: 在 Workflow 执行前采集基础行情、财务与新闻数据
    guidance_prompt: |
      先满足后续分析节点对基础数据的需要，再补充新闻与公告摘要。
      优先使用本地结构化工具，不要重复调用等价工具。
    model:
      provider: openai
      model: gpt-4o
      temperature: 0.1
    tool_sources:
      - type: local
        name: search_stock_info
      - type: local
        name: get_financial_data
    exclusive_tool_sources:
      - type: local
        name: search_stock_info
      - type: local
        name: get_financial_data
```

#### 3.2.1 Collector Prompt 组成

Collector 运行时 prompt 由四段拼装：

1. **系统固定 Collector Prompt** — 定义边界：只做采集、整理、引用，不直接下投资结论
2. **自动生成的 Workflow 需求摘要** — 从后续节点的类型、角色说明、Department objective 中抽取“需要什么数据”
3. **用户填写的 `guidance_prompt`** — 补充采集顺序、工具使用细节、数据偏好
4. **本次运行 `user_input`** — 标的、问题、时间范围等输入

自动生成的 Workflow 摘要只使用精简画像，不直接拼接下游节点完整 `system_prompt`，避免提示词污染和上下文膨胀。

#### 3.2.2 Collector 工具控制

一期采用“用户选允许池，LLM 在池内决策”的半手动模式：

- 用户手动选择 Collector 可用的 `tool_sources`
- LLM 只在这些已选工具中决定调用顺序与实际使用子集
- 用户可额外声明 `exclusive_tool_sources`
- 当前 Workflow 一旦挂载该 Collector，`exclusive_tool_sources` 会在本次运行中从后续节点工具集中全局移除

一期不做按 step 动态分配工具，只做**精确匹配的全局剥离**。这样规则简单、可解释，也足够满足“基础工具先在 Collector 阶段用完”的目标。

### 3.3 Department

`Department` 是一组 Agent 的协作单元，至少包含：

- **成员 Agent** — 执行具体分析
- **manager** — 负责收口（单人 Department 除外，Agent 自身兼任）
- **工作方式** — 决定内部如何协作
- **目标** — 本次协作要达成什么
- **对外交付** — `final_result` + 可选 `data_attachments`

最小配置示例：

```yaml
departments:
  - id: research_dept
    name: 研究部门
    members: [fundamental_analyst, market_analyst, event_analyst]
    manager: research_manager
    work_mode: board_collaboration
    objective: 形成研究结论
```

#### 3.3.1 数据研究 Department（可选）

即使 Workflow 已挂载 Collector，仍可配置专门的数据研究 Department，但职责应从“重复抓基础数据”收敛为：

- 校验 Collector 提供的数据完整性
- 补充少量未覆盖的特殊数据
- 将多源数据整理为更利于下游消费的结构化附件

推荐顺序：

```text
Collector 预采集 → 数据研究 Department（补充 / 校验 / 整理）→ 分析 Department
```

### 3.4 Workflow

`Workflow` 定义哪些 Collector / Agent / Department 参与、前后顺序、步骤间依赖关系。

默认按列表顺序执行，复杂分叉场景才显式声明依赖。用户可在 Workflow 中直接引用 Department 或单个 Agent，并可在 Workflow 级别选择是否挂载一个 Collector。

**Workflow / Step 关键字段：**

| 字段 | 所在层级 | 值类型 | 含义 |
|------|----------|--------|------|
| `collector_id` | Workflow | Collector id | 可选，绑定前置 Collector |
| `agent:` | Step | Agent id | 直接引用单个 Agent；运行时自动包装为单人 Department 执行 |
| `department:` | Step | Department id | 引用完整 Department（多成员协作场景） |

> 运行时统一规则：`agent:` 字段在运行时自动包装成单人 Department 执行；`collector_id` 则在运行时注入为系统隐藏首节点，不出现在用户配置的 step 列表中。

YAML 层语义清晰（引用 Agent 用 `agent:`，引用 Department 用 `department:`，挂载 Collector 用 `collector_id`），运行层再统一为“Collector 首阶段 + Department 结果包”两层边界。

#### 3.4.1 Collector 挂载与隐藏首节点

若 Workflow 配置了 `collector_id`，运行时自动执行以下规则：

1. 注入系统隐藏 step：`__collector__`
2. 先运行 Collector，产出 `final_result` 摘要和 `data_attachments`
3. 将 `__collector__` 追加为所有用户 step 的直接上游
4. 计算每个 step 的有效工具集：`节点声明工具 - collector.exclusive_tool_sources`

这样做的目的：

- 让所有后续 step 都能通过现有 `latest_upstream_results` 机制直接看到 Collector 结果
- 不需要为一期额外设计第二套上下文分发通道
- 用最小改动实现“Collector 先收集，后续节点少带工具”

#### 3.4.2 单人 Department 简化路径

单人 Department 的执行链：

```text
Agent 执行 → 输出即为 final_result → 收集 data_attachments（如有）→ 组装 DepartmentResultPackage → 写回 graph state
```

跳过 manager 收口阶段，因为单人场景下无需汇总多个成员结果。

最小 Workflow 示例（挂载 Collector，step 中同时引用 Agent 和 Department）：

```yaml
workflow:
  name: 股票深度分析
  collector_id: market_collector
  steps:
    - id: data_research
      department: data_research_dept

    - id: research
      department: research_dept
      depends_on: [data_research]

    - id: manager_review
      agent: research_manager
      depends_on: [research]
```

---

## 4. Department 工作方式

支持 5 种工作方式，**第一阶段只实现 `sequential` + `debate`**：

| 模式 | 阶段 | 说明 |
|------|------|------|
| `sequential` | 一期 | 最简单，验证主链流转 |
| `debate` | 一期 | 多空对抗，验证复杂协作 |
| `board_collaboration` | 二期 | 与 roundtable 控制流差异小，后续考虑合并 |
| `roundtable` | 二期 | 同上 |
| `sequential_review` | 二期 | 依赖 HITL，适合子图化后实现 |

各模式的差异只体现在内部协作阶段，不改变对外发布流程：

```text
接收输入 → 按 work_mode 运行内部协作 → manager 收口 → 生成 final_result → 写回 graph state
```

### 4.1 sequential

```text
接收输入 → 成员 A → 成员 B → 成员 C → manager 收口 → final_result
```

严格顺序执行，后一个成员读取前一个成员的结果继续推进，最像线性流水线。

#### 上下文注入策略

每个成员执行时注入的上下文：

1. **Department objective** — 所有成员共享
2. **上游结果** — `latest_upstream_results`（`final_result` + `data_attachments`），仅第一个成员注入
3. **前序成员输出** — 采用**累积注入**：成员 C 可以看到 A 和 B 的全部输出

累积注入的原因：sequential 模式中每个成员分析角度不同，后续成员需要综合前序分析。上下文过长时通过第 9 章的上下文压缩机制自动处理。

> 上游结果只在第一个成员执行时注入，后续成员通过前序输出间接获取，避免 prompt 膨胀。

### 4.2 board_collaboration

```text
接收输入 → 初始化共享板 → 各成员补充（可多轮）→ manager 收口 → final_result
```

成员围绕共享工作板协作，重点是补证、修正、标注分歧。适合研究部门、多视角补充证据场景。

### 4.3 roundtable

```text
接收输入 → 第 1 轮各成员发言 → 轮次小结 → 第 2 轮回应 → 轮次小结 → manager 总结 → final_result
```

有明确轮次，每轮基于上一轮继续讨论。适合复杂议题交换观点。

### 4.4 debate

```text
接收输入 → 正方观点 → 反方观点 → 若干轮攻防 → judge 裁决 → manager 基于裁决生成 final_result
```

#### judge 与 manager 的角色分离

- **judge**：内部协作参与者，中立评判论据质量和胜负，输出是内部协作产物
- **manager**：负责基于 judge 裁决组织正式文档，关注可读性和完整性

分离原因：裁判关注论据质量，manager 关注文档交付，同一角色完成两种思维模式易导致裁决结论被无意修改。

```yaml
departments:
  - id: debate_dept
    name: 辩论部门
    members: [bull_analyst, bear_analyst]
    judge: debate_judge
    manager: research_manager
    work_mode: debate
    debate_rounds: 3
    objective: 暴露多空分歧并裁决
```

### 4.5 sequential_review

```text
接收输入 → 作者提交 → 审阅者给意见 → 必要时修订 → manager 审批 → final_result
```

核心是逐级把关，适合风控、审稿、经理验收场景。人工审批优先使用 LangGraph 的 `interrupt()` / `Command(resume=...)`。

### 4.6 工作模式扩展接口

所有工作模式实现统一接口，新增模式只需实现并注册。

每个模式实现两个核心方法：

- `validate_config`：校验 Department 配置是否满足该模式要求
- `run_collaboration`：执行内部协作，返回结果交给外层 manager 收口

协作输出至少包含：各成员输出、中间产物（看板、辩论日志等）、judge 裁决（debate 专用）。

```python
WORK_MODE_REGISTRY: dict[str, type[WorkMode]] = {
    "sequential": SequentialMode,
    "board_collaboration": BoardCollaborationMode,
    "roundtable": RoundtableMode,
    "debate": DebateMode,
    "sequential_review": SequentialReviewMode,
}
```

新增模式只需：实现 `WorkMode` 接口 → 注册到 `WORK_MODE_REGISTRY` → 外层收口流程不用动。

---

## 5. Department 结果体系

### 5.1 内部产物与对外产物

Department 的产物分两层：

| 层级 | 内容 | 用途 |
|------|------|------|
| **内部产物** | 成员分析稿、共享看板、辩论日志、审阅意见、中间摘要、judge 裁决 | 内部协作 + 事后追溯（通过数据库查询） |
| **对外产物** | `final_result` + `data_attachments` | 写回 graph state、供下游消费、Workflow 流转 |

内部产物默认不作为跨 Department 的主流转输入。

### 5.2 结果包模型

Department 对外发布采用**单文档 + 可选数据附件**模型：

#### final_result

Department 的正式结果文档，同时也是下游的默认消费对象。必须独立成立，不依赖其他补充说明。

示例：研究报告、裁决文档、审批文档、数据整理报告。

#### data_attachments

结构化数据附件（可选），保持原始数据的结构化传递，避免被 LLM 总结时压缩或丢失。供下游 prompt 直接引用，不替代 `final_result`。

```python
class DataAttachment(TypedDict):
    id: str
    type: Literal["table", "text", "list", "json"]
    title: str
    content: str

class DepartmentResultPackage(TypedDict):
    department_id: str
    step_id: str
    final_result: str                              # 正式结果文档（必有）
    data_attachments: list[DataAttachment] | None   # 结构化数据附件（可选）
    completed_at: str
```

#### data_attachments 大小限制

| 限制项 | 上限 |
|--------|------|
| 单个 `DataAttachment.content` | 4000 tokens |
| 单个结果包所有 `data_attachments` 合计 | 16000 tokens |

超过上限时自动截断，末尾附加 `[数据已截断，完整数据可通过 result_docs 表查询]`。具体上限可在 Workflow 运行配置中指定。

### 5.3 为什么是单文档而非双文档

原始设计有 `final_result` + `published_outputs` 双文档模型，改为单文档 + 数据附件的原因：

1. **避免冗余 LLM 调用** — 双文档在 3~5 个 Department 的 Workflow 中额外增加 6~10 次调用
2. **消除内容重叠** — 两份文档内容高度相似
3. **数据传递用附件解决** — `data_attachments` 独立传递结构化数据，更精确
4. **简化流式体验** — 只需一次文档生成的流式输出

### 5.4 结果整理流程

Department 结果通过一次 LLM 整理动作生成（流式输出），由 **manager** 负责触发。

**标准路径**：

```text
Department 内部协作 → manager 收口 → 结果整理 prompt → 生成 final_result（流式）
```

**debate 模式**：

```text
Department 内部辩论 → judge 裁决 → manager 基于裁决收口 → 结果整理 prompt → 生成 final_result（流式）
```

整理输入：内部协作结果 + manager 收口判断 + judge 裁决（如有）。整理只负责收口、定结论、形成正式文档、确保关键数据引用完整。

### 5.5 data_attachments 的生成方式

`data_attachments` 不由 LLM 生成，而是系统从工具调用返回值中自动收集：

1. Agent 调用工具，工具返回结构化数据
2. 系统从工具调用记录中提取标记为结构化数据的返回值
3. 自动组装为 `DataAttachment` 列表

> **工具标记协议**：通过 `@data_source_tool` 装饰器标记工具返回值为结构化数据，详见 3.1.2 节。

收集责任在系统侧（Department 执行框架），Agent 只需正常调用工具。原始数据不经过 LLM "加工"，保持准确性。

---

## 6. Workflow 编排与执行

Workflow 外层使用 `LangGraph` 按 DAG 编排 step；若挂载 Collector，则先运行系统注入的隐藏首节点 `__collector__`，再执行用户配置层的 Agent / Department step。

线性流程是 DAG 的特例，多上游汇聚天然适合 DAG 表达：

```text
[数据研究] ──┐
            ├──> [基本面分析] ──┐
            ├──> [市场分析]   ──┼──> [辩论] ──> [风控]
            └──> [事件分析]   ──┘
```

### 6.1 Workflow 职责

Workflow **只负责**：

1. 选择当前 step
2. 根据 topology 从 `upstream_results` 中提取 `latest_upstream_results`
3. 若 Workflow 挂载 Collector，则先执行 Collector 并改写本次运行的工具可见性
4. 调用当前 step 的执行单元
5. 接收结果包并更新 graph state
6. 推进到下一步

**不负责**：Department 内部协作、结果整理 prompt 细节、业务分析内容。

### 6.2 Step 统一执行

在 Workflow 眼里，所有**用户定义的 step** 统一为 Department 级执行单元：

- Department step → 直接执行
- Agent step → 自动包装成单人 Department，走简化路径（见 3.4.2）
- Collector → 不是普通 step，而是运行时插入的系统节点

**合成 Department ID 规则**：`agent:` step 自动包装时，合成 `department_id = "__auto_dept_{agent_id}"`。合成 ID 带固定前缀 `__auto_dept_`，代码可据此判断是否为自动包装。同时 `StepRuntimeInfo.agent_id` 和 `step_runs.agent_id` 记录原始 Agent id，方便溯源。

统一后：Collector 负责前置数据准备与工具收缩；用户 step 仍然以 graph state 为输入，执行后交回统一结果包。

```text
Workflow DAG → Department 执行节点 → Department 内部按 work_mode 执行
```

### 6.3 DAG 并行执行

#### 6.3.1 State 合并策略

并行分支各自写入 `step_id → result_package`，通过 reducer 合并：

```python
def merge_upstream_results(
    existing: dict[str, list[DepartmentResultPackage]],
    new: dict[str, list[DepartmentResultPackage]],
) -> dict[str, list[DepartmentResultPackage]]:
    """按 step_id 追加，不覆盖"""
    merged = {**existing}
    for step_id, packages in new.items():
        if step_id not in merged:
            merged[step_id] = []
        merged[step_id].extend(packages)
    return merged


def merge_step_runtime(
    existing: dict[str, StepRuntimeInfo],
    new: dict[str, StepRuntimeInfo],
) -> dict[str, StepRuntimeInfo]:
    """按 step_id 覆盖（同一 step 后写优先）"""
    return {**existing, **new}
```

`step_runtime` 同样使用 reducer 按 `step_id` 合并。

#### 6.3.2 并行调度

利用 LangGraph 条件边和 `Send()` 实现：

1. `prepare_step` 节点判断哪些 step 的所有上游已完成
2. 多个 step 满足条件时，用 `Send()` 并行派发
3. 各 step 独立执行，通过 reducer 合并
4. 回到 `prepare_step` 检查新的可执行 step

> **实现备注**：DAG 结构运行前已确定，优先验证原生条件边并行是否满足需求，`Send()` 作为备选。

#### 6.3.3 并行失败处理

1. 失败分支标记 `status = "failed"`，其他分支不受影响
2. 下游汇聚时检查上游 status：
   - `on_failure: skip_and_continue` → 下游继续，注入失败占位包
   - `on_failure: fail_workflow` → 终止 Workflow

失败占位包：
```python
DepartmentResultPackage(
    department_id=failed_dept_id,
    step_id=failed_step_id,
    final_result="[上游 step 执行失败，相关数据缺失，请基于现有信息工作]",
    data_attachments=None,
    completed_at=failure_time,
)
```

#### 6.3.4 并行流式输出隔离

每个 SSE event 携带 `department_id` + `step_id`，UI 按部门分栏展示。`agent:` step 的 `department_id` 为合成 id（`__auto_dept_{agent_id}`），前端可据此识别并渲染为 Agent 视图而非 Department 视图。

### 6.4 latest_upstream_results 的计算

> `latest_upstream_results` 不是 LangGraph 的可见性过滤，而是调度层在 step 执行前主动计算的上下文注入。

**提取规则**：
1. 根据 `topology.dependencies[current_step_id]` 确定直接上游列表
2. 从 `upstream_results` 中取每个上游的最新结果包（`[-1]`）
3. 组装为 `dict[str, DepartmentResultPackage]`

若 Workflow 挂载了 Collector，则运行时会把 `__collector__` 追加到每个用户 step 的依赖中，因此所有用户 step 的 `latest_upstream_results` 至少都可见 Collector 的最新结果包。

> **并行安全**：作为局部变量传入 Department，不写入 graph state，无竞态。

**第一个用户 step 的输入**：

- 未挂载 Collector 时：无上游依赖，`latest_upstream_results` 为空，输入来源是 `state["run"]["user_input"]`
- 已挂载 Collector 时：`latest_upstream_results` 至少包含 `__collector__`

`user_input` 由启动 API 传入，写入 `RunInfo` 后不可变。详见第 14 章运行生命周期。

### 6.5 Workflow 最终输出

Workflow 最终输出 = DAG 终端节点的结果包。

- 单终端节点：直接输出
- 多终端节点：按 `step_id` 字典序排列，第一个作为主输出，其余作为补充附件

> **配置校验**：多终端节点且未配置汇聚 step 时，系统给出警告（不阻断）。
> 需要合并为一份文档的，应在 DAG 末尾配置"报告 Department"。

---

## 7. WorkflowState 设计

`WorkflowState` 就是 LangGraph graph 的 state schema（TypedDict），不是另一套状态机制。承载两类信息：

1. Workflow 运行信息
2. 跨 Department 流转的结果包

持久化由 `checkpointer` 负责，每次运行绑定 `thread_id`，启动时快照完整配置。

### 7.1 类型定义

```python
class RunInfo(TypedDict):
    workflow_run_id: str   # 本次运行唯一标识（一期直接对应 workflow_runs.id）
    workflow_id: str       # 所属 Workflow 配置 id
    status: Literal["pending", "running", "completed", "failed", "cancelled", "interrupted"]
    # ↑ 完整状态机见 §14.4；从 step_runtime 状态集合推导
    user_input: str
    config_snapshot_hash: str
    # ↑ 配置快照的哈希值（非完整 JSON）。仅用于快速对比/溯源，避免将大型配置
    #   JSON 全量写入 LangGraph checkpointer state。完整快照 JSON 在 Workflow
    #   启动时由 POST /run 写入 workflow_runs.config_snapshot_json。

class TopologyInfo(TypedDict):
    steps: list[str]
    dependencies: dict[str, list[str]]    # step_id → 上游 step_id 列表

class StepRuntimeInfo(TypedDict):
    step_id: str
    department_id: str          # 真实 Department id 或合成 id（见 §6.2）
    agent_id: str | None        # 仅 agent: step 有值，department: step 为 None
    collector_id: str | None    # 仅隐藏 __collector__ step 有值，其余为 None
    status: Literal["pending", "running", "completed", "failed", "skipped"]
    started_at: str | None
    ended_at: str | None

class WorkflowState(TypedDict, total=False):
    run: RunInfo
    topology: TopologyInfo

    upstream_results: Annotated[
        dict[str, list[DepartmentResultPackage]],
        merge_upstream_results,
    ]   # step_id → 历史结果包列表（reducer 合并并行分支）

    step_runtime: Annotated[
        dict[str, StepRuntimeInfo],
        merge_step_runtime,
    ]   # step_id → 运行状态（reducer 合并并行分支）
```

**命名约定（一期）**：

- `workflow_id` 只表示 Workflow 配置实体 ID
- `workflow_run_id` 表示一次运行记录的主键（`workflow_runs.id`）
- 当前实现不再单独引入运行时 `run_id` 字段；执行器入参、EventBus channel key、`observability_events.workflow_run_id`、`step_runs.workflow_run_id`、LangGraph `thread_id` 统一复用 `workflow_run_id`

这样做的原因是一期只有"一次 Workflow 运行 = 一条持久化运行记录 = 一个实时事件通道 = 一个 checkpointer 线程"这一层语义，继续拆出独立 `run_id` 只会增加传参、对齐和排障成本。

> `DataAttachment` 和 `DepartmentResultPackage` 的类型定义见第 5.2 节。

### 7.2 字段说明

| 字段 | 说明 |
|------|------|
| `run` | 运行全局信息：`workflow_run_id` 关联数据库记录，`status` 完整状态机见 §14.4。恢复依赖 `thread_id` + `checkpointer` |
| `topology` | 步骤与依赖关系，启动时由配置初始化 |
| `upstream_results` | 完整历史结果包池。常规场景每 step 一个包，重试时追加新版本。调度层取 `[-1]` |
| `step_runtime` | step 级运行状态，不含 Department 内部细节；隐藏 `__collector__` 也在此记录一条运行状态 |

**从 graph state 中移除的字段**：
- `latest_upstream_results` — 调度层计算的局部变量，不入 state（见 6.4 节）
- `department_runs` — Department 内部状态只写数据库 `step_runs` 表
- `artifacts` — 内部中间产物只写数据库

---

## 8. 上游结果流转规则

### 8.1 结果包

每个 Department 对外产出一个结果包（`DepartmentResultPackage`），包含 `final_result`（必有）+ `data_attachments`（可选）。作为统一结果包绑定保存，不在 state 中分散存放。

### 8.2 下游消费规则

下游默认消费 `latest_upstream_results`（当前 step 可见的上游最新结果包集合），读取每个包的：

- `final_result`（分析结论）
- `data_attachments`（原始数据，如有）

若 Workflow 已挂载 Collector，则每个用户 step 默认都能读取 `__collector__` 的 `data_attachments`，应优先消费这些基础数据，而不是重新调用被剥离的基础工具。

消费模型极简：

> 下游只通过 `latest_upstream_results` 消费上游输出，不提供额外补读工具。
> 后续版本如确需读取非直接上游的历史数据，再按需引入。

---

## 9. 上下文管理

### 9.1 输入整理约定

只使用轻量辅助函数完成上下文整理，不引入独立框架层。

Department 节点执行时，基于 graph state 读取可见内容，用辅助函数整理成执行输入：

- 当前任务目标
- 上游分析结论（`final_result`）
- 上游原始数据（`data_attachments`）
- Department 共享上下文
- 当前 actor 私有上下文

这只是节点执行前的输入整理，不扩展成中间框架层。

### 9.2 上下文压缩

Department 内部协作中，消息上下文可能因多轮协作、工具返回大量数据等原因膨胀。当 token 数接近上下文窗口时需自动压缩。

#### 触发条件与阈值

| 参数 | 建议值 |
|------|--------|
| `max_tokens_before_summary` | 模型上下文窗口的 70% |
| `max_tokens` | 模型上下文窗口的 50% |
| `max_summary_tokens` | 512 |

#### 压缩策略：滚动摘要

1. 将超出阈值的旧消息用 LLM 压缩为一条摘要
2. 保留最近消息不动
3. 再次超出时基于已有摘要增量更新

压缩后结构：`[system_message] + [summary_message] + [recent_messages]`

#### 实现方式

优先使用 `langmem` Short Term Memory：

- **第一阶段**：`summarize_messages()` 函数式调用，`RunningSummary` 作为 Department 内部局部状态
- **第二阶段**：迁移为 `SummarizationNode`，存入子图 state

```python
from langmem.short_term import summarize_messages, RunningSummary

def invoke_agent_with_compression(
    messages: list,
    running_summary: RunningSummary | None,
    model,
    max_tokens: int,
) -> tuple[AIMessage, RunningSummary | None]:
    result = summarize_messages(
        messages,
        running_summary=running_summary,
        model=model.bind(max_tokens=512),
        max_tokens=max_tokens,
        max_tokens_before_summary=int(max_tokens * 1.4),
        max_summary_tokens=512,
    )
    response = model.invoke(result.messages)
    return response, result.running_summary
```

#### 适用范围

| 场景 | 启用压缩 | 说明 |
|------|---------|------|
| Department 内部多轮协作 | 是 | 轮次累积可能超窗口 |
| Agent 多轮工具调用（ReAct） | 是 | 工具返回数据可能很大 |
| manager 收口 | 视情况 | 成员输出很多时可能超窗口 |
| 单人 Department 单次执行 | 否 | 无累积 |

#### data_attachments 与压缩的关系

`data_attachments` 不参与消息压缩，作为独立结构化数据块注入 prompt。因此：

- 压缩只处理 `messages`
- `data_attachments` 大小由 5.2 节 token 上限独立控制
- 实际可用上下文 = 窗口 - `data_attachments` - 系统提示
- `max_tokens_before_summary` 需考虑 `data_attachments` 预留空间

---

## 10. 记忆能力规划

选择 `langmem` 作为 Agent 记忆能力基础库。

### 10.1 能力总览与引入阶段

| langmem 能力 | 说明 | 场景 | 阶段 |
|:---|:---|:---|:---|
| Short Term Memory | 消息超窗口时自动摘要压缩 | 多轮协作、多轮工具调用 | **一期（已采纳，见 9.2）** |
| Semantic Memory (Collection) | 按条目存储/检索事实知识 | Agent 跨 Workflow 复用分析知识 | **二期** |
| Episodic Memory | 保存成功交互为 few-shot 示例 | 辩论攻防积累、分析路径复用 | **三期** |
| Procedural Memory | 基于反馈自动优化 prompt | prompt 持续优化 | **远期** |

### 10.2 Semantic Memory（二期）

场景：Agent 跨 Workflow 复用分析知识。

```text
首次分析贵州茅台：
  → 研究员发现 "Q3 营收同比增长 15%，毛利率 92%"
  → Workflow 完成后异步提取关键发现为 semantic memory
  → 存入 LangGraph Store，namespace=("agent_knowledge", "{agent_id}")

再次分析贵州茅台：
  → 执行前搜索历史知识 → 作为已知背景注入 → 聚焦增量变化
```

实现要点：
- 提取时机：Workflow 完成后异步（Background Memory Formation）
- 存储：`LangGraph Store`（`AsyncPostgresStore`）
- 检索：`store.search()` 或 `create_search_memory_tool`
- 命名空间：`("agent_knowledge", "{agent_id}")` — 按 Agent 隔离

### 10.3 Episodic Memory（三期）

把成功的分析 Workflow 浓缩为 few-shot 示例，辩论质量随运行次数提升。

前提：至少 30 次 Workflow 运行 + 已建立质量评估标准。

### 10.4 明确不引入的能力

- **Semantic Memory Profile**：用户偏好直接用配置字段表达
- **Procedural Memory**：依赖反馈闭环，当前没有

---

## 11. Agent 执行模型

### 11.1 自实现 ReAct 循环

Agent 采用自实现的 ReAct（Reasoning + Acting）循环，不使用 `create_react_agent` 等框架预制方案。

选择自实现的原因：

1. **data_attachments 自动收集** — 在工具调用循环中直接识别和收集，无需 callback/middleware 间接拦截
2. **流式事件粒度更细** — 每一步（LLM 推理、工具调用、工具返回）都可发射独立 SSE 事件
3. **错误处理精细可控** — 工具超时、MCP 连接断开等异常直接在循环中处理
4. **上下文压缩无缝集成** — 每轮工具调用后检查消息 token 数，超阈值自动压缩

### 11.2 核心执行逻辑

```python
async def run_agent(
    model: BaseChatModel,
    tools: list[BaseTool],
    messages: list[BaseMessage],
    *,
    max_tool_rounds: int = 15,
    event_emitter: EventEmitter | None = None,
    running_summary: RunningSummary | None = None,
    max_tokens_before_summary: int | None = None,
) -> AgentResult:
    tools_by_name = {t.name: t for t in tools}
    data_attachments: list[DataAttachment] = []
    rounds = 0

    while rounds < max_tool_rounds:
        # 1. LLM 调用（流式）
        response = AIMessage(content="")
        async for chunk in model.bind_tools(tools).astream(messages):
            response = response + chunk
            if event_emitter:
                event_emitter.emit("agent.streaming_delta", chunk)
        messages.append(response)

        # 2. 无 tool_calls → 结束
        if not response.tool_calls:
            break

        # 3. 执行工具 → 收集结果
        for tool_call in response.tool_calls:
            tool = tools_by_name.get(tool_call["name"])
            if tool is None:
                messages.append(ToolMessage(
                    content="工具不存在", tool_call_id=tool_call["id"]
                ))
                continue
            if event_emitter:
                event_emitter.emit("agent.tool_calling", tool_call["name"])

            result = await tool.ainvoke(tool_call["args"])

            # data_attachments 自动收集
            if getattr(tool, "is_data_source", False):
                data_attachments.append(DataAttachment(
                    id=tool_call["id"],
                    type=getattr(tool, "data_type", "json"),
                    title=getattr(tool, "data_title", tool_call["name"]),
                    content=result,
                ))

            messages.append(ToolMessage(
                content=result, tool_call_id=tool_call["id"]
            ))

            if event_emitter:
                event_emitter.emit("agent.tool_result", tool_call["name"])

        rounds += 1

        # 4. 上下文压缩检查
        if max_tokens_before_summary and count_tokens(messages) > max_tokens_before_summary:
            messages, running_summary = await compress_messages(
                messages, running_summary, model
            )

    return AgentResult(
        output=response.content,
        data_attachments=data_attachments if data_attachments else None,
        messages=messages,
        running_summary=running_summary,
    )
```

### 11.3 设计约束

| 约束 | 说明 |
|------|------|
| **最大工具轮次** | 默认 15 轮，防止无限循环。超过后用最后一次 LLM 响应作为输出 |
| **工具调用超时** | 单个工具调用默认 30s 超时，MCP 工具默认 60s |
| **并行工具调用** | 模型返回多个 `tool_calls` 时顺序执行（一期），二期可改为 `asyncio.gather` 并行 |
| **工具不存在** | `tool_call["name"]` 不在 `tools_by_name` 中时，返回 `ToolMessage(content="工具不存在")` 让 LLM 自行调整 |

### 11.4 流式事件

自实现 ReAct 循环在每个步骤发射 SSE 事件：

| 事件 | 时机 | payload |
|------|------|---------|
| `agent.llm_start` | LLM 开始推理 | `{ agent_id }` |
| `agent.streaming_delta` | 每个 token | `{ agent_id, delta_text }` |
| `agent.llm_end` | LLM 响应完成 | `{ agent_id, has_tool_calls }` |
| `agent.tool_calling` | 准备调用工具 | `{ agent_id, tool_name }` |
| `agent.tool_result` | 工具返回 | `{ agent_id, tool_name }` |
| `agent.completed` | Agent 执行完成 | `{ agent_id, output_preview }` |

---

## 12. YAML 配置体系

### 12.1 设计原则

- **YAML 是配置的标准交换格式**，支持版本管理、分享、批量导入
- **数据库是运行时唯一数据源**，不存在"有的从 YAML 读、有的从 DB 读"的分歧
- **双轨创建**：用户可通过 UI（API）或 YAML 文件创建配置，两条路径最终写入同一数据库

```text
YAML 文件 ──(import)──→ 数据库 ←──(API 创建)── 前端 UI
                           │
                        运行时读取
                           │
                     ←──(export)── 数据库 ──→ YAML 文件
```

### 12.2 YAML 结构规范

一个 YAML 文件可描述完整的 Workflow 流水线（包含 Agent、Department、Workflow 定义），也可以只描述部分实体。

#### 完整示例

```yaml
# workflow_stock_analysis.yaml
version: "1"

collectors:
  - id: market_collector
    name: 市场预采集器
    description: 在 Workflow 执行前采集基础行情、财务和新闻
    guidance_prompt: |
      优先采集基础行情和财务数据，再补充新闻与公告摘要。
      若基础工具已足够满足后续节点，不要重复调用等价工具。
    model:
      provider: openai
      model: gpt-4o
      temperature: 0.1
    tool_sources:
      - type: local
        name: search_stock_info
      - type: local
        name: get_financial_data
    exclusive_tool_sources:
      - type: local
        name: search_stock_info
      - type: local
        name: get_financial_data

agents:
  - id: fundamental_analyst
    name: 基本面分析师
    role_description: 分析财务报表与基本面指标
    system_prompt: |
      你是一名资深基本面分析师...
    model:
      provider: anthropic
      model: claude-4-sonnet
      temperature: 0.3

  - id: research_manager
    name: 研究经理
    role_description: 负责汇总研究成果，形成结论
    system_prompt: |
      你是研究部门经理...
    model:
      provider: dashscope
      model: qwen-max

departments:
  - id: data_research_dept
    name: 数据研究部门
    work_mode: sequential
    members: [fundamental_analyst]
    manager: research_manager
    objective: 校验 Collector 提供的数据，并补充必要的结构化整理

  - id: analysis_dept
    name: 基本面分析部
    work_mode: sequential
    members: [fundamental_analyst]
    manager: research_manager
    objective: 深入分析基本面，形成研究结论

workflow:
  name: 股票深度分析
  description: Collector 预采集 → 数据整理 → 基本面分析的标准研究流程
  collector_id: market_collector
  steps:
    - id: data_research
      department: data_research_dept
    - id: analysis
      department: analysis_dept
      depends_on: [data_research]
```

#### 单独描述 Agent

```yaml
version: "1"

agents:
  - id: event_analyst
    name: 事件驱动分析师
    role_description: 追踪重大事件对股价的影响
    system_prompt: |
      你是一名事件驱动分析师...
    model:
      provider: gemini
      model: gemini-2.0-flash
    tool_sources:
      - type: local
        name: search_news
      - type: mcp
        uri: http://localhost:3002
```

### 12.3 Import / Export

| 操作 | API 端点 | CLI 命令 | 说明 |
|------|---------|---------|------|
| 导入 | `POST /api/config/import` | `uv run neo-stock-team import <file.yaml>` | YAML → 校验 → 写入数据库 |
| 导出 | `GET /api/config/export?scope=workflow&id=xxx` | `uv run neo-stock-team export --workflow <id>` | 数据库 → YAML 文件 |

**导入行为**：
- `id` 已存在 → 更新（覆盖）
- `id` 不存在 → 创建
- 支持 dry-run 模式：只校验不写入

**导出范围**：
- 导出 Workflow 时自动包含关联的 Collector、Department 和 Agent 定义
- 导出单个 Collector / Agent / Department 只包含自身定义

### 12.4 校验规则

YAML 导入时执行以下校验：

1. **Schema 校验** — 字段类型、必填字段（复用 Pydantic schema）
2. **Step 执行目标互斥** — 每个 step 必须且只能包含 `agent:` 或 `department:` 其中之一；两者同时存在或均缺失均为校验失败
3. **引用完整性** — `workflow.collector_id` 必须在 collectors 注册表中存在；`agent:` 的值必须在 agents 注册表中存在；`department:` 的值必须在 departments 注册表中存在
4. **工具存在性** — `local` 工具必须在注册表中注册；`mcp` 的 uri 格式合法
5. **Collector 专属工具约束** — `exclusive_tool_sources` 必须是 `tool_sources` 的子集，不允许引用未授权工具
6. **模型配置** — `provider` 必须是受支持的值；`openai_compatible` 必须提供 `base_url`

---

## 13. 整体执行链

```text
用户配置 Agent / Collector / Department / Workflow
  ↓
Workflow 启动，快照运行时配置
  ↓
若挂载 Collector，组装 Collector Prompt
  ↓
执行隐藏首节点 __collector__
  ↓
写入 Collector summary + data_attachments
  ↓
从后续节点工具集中剥离 collector.exclusive_tool_sources
  ↓
Workflow 按 DAG 依赖执行用户 step
  ↓
prepare_step: 根据 topology 提取 latest_upstream_results
  ↓
[标准路径]                              [简化路径（单人 Department）]
Department 内部协作（按 work_mode）        Agent 执行（流式输出）
  ↓                                       ↓
manager 收口（debate 先 judge 裁决）      输出即为 final_result
  ↓
生成 final_result（流式输出）
  ↓                                       ↓
收集 data_attachments（如有）              收集 data_attachments（如有）
  ↓                                       ↓
                [统一]
          组装 DepartmentResultPackage
                  ↓
          写回 LangGraph graph state
          ├── upstream_results[step_id].append(result_package)
          └── step_runtime[step_id].status = "completed"
                  ↓
          下游消费 latest_upstream_results（默认含 __collector__）
```

运行过程中的进度暴露通过两条管道：

1. **实时管道**：SSE（Server-Sent Events）推送 → UI
2. **持久化管道**：写入数据库 → 事后查阅

---

## 14. 运行生命周期

### 14.1 启动模型：后台任务 + 事件总线

`POST /api/workflows/{workflow_id}/run` 立即返回 `workflow_run_id`，执行在后台任务中异步进行。若 Workflow 挂载了 Collector，则配置快照中同时包含该 Collector 定义，并在运行图构建阶段注入隐藏 `__collector__` 节点：

```python
# api/runs.py（/api/workflows/{workflow_id}/run 路由由此文件负责）
async def run_workflow(workflow_id: str, user_input: str, current_user: User):
    workflow_run_id = new_uuid()
    run = await create_workflow_run(
        id=workflow_run_id,
        workflow_id=workflow_id,
        user_id=current_user.id,
        user_input=user_input,
        thread_id=workflow_run_id,
    )
    asyncio.create_task(
        execute_workflow(
            workflow_run_id=workflow_run_id,
            workflow_id=workflow_id,
            user_input=user_input,
        )
    )
    return {"workflow_run_id": run.id}

# engine/executor.py
async def execute_workflow(workflow_run_id: str, workflow_id: str, user_input: str):
    try:
        run_info = RunInfo(
            workflow_run_id=workflow_run_id,
            workflow_id=workflow_id,
            user_input=user_input,
            status="running",
            config_snapshot_hash=snapshot_config(workflow_id),
        )
        async for event in graph.astream_events(
            {"run": run_info, "topology": load_topology(workflow_id)},
            config={"configurable": {"thread_id": workflow_run_id}},
            version="v2",
        ):
            business_event = map_to_business_event(event)
            if business_event:
                # 先落库获取 DB 生成的 seq，再 publish 携带 seq 的事件
                # 保证实时流与历史回放使用同一 seq 序号，客户端可据此去重
                seq = await insert_observability_event(workflow_run_id, business_event)
                await event_bus.publish(
                    workflow_run_id,
                    {**business_event, "seq": seq},
                )
        await mark_run_completed(workflow_run_id)
    except Exception as e:
        await mark_run_failed(workflow_run_id, str(e))
    finally:
        await event_bus.close_channel(workflow_run_id)
```

**为什么一期统一命名**：

1. `workflow_runs.id` 已经是持久化主键，`observability_events` 和 `step_runs` 都天然依赖它做外键。
2. 实时链路里，EventBus channel 和 SSE 订阅也需要一个全局唯一、稳定、可追溯的 key。
3. LangGraph checkpointer 还需要 `thread_id` 做恢复锚点；一期直接令 `thread_id = workflow_run_id`，排查最直接。

所以当前文档统一写成 `workflow_run_id`。如果后面继续写 `run_id`，只能表达一种"运行时别名"，而不是新的数据实体。

### 14.2 SSE 订阅：解耦于执行

`GET /api/workflows/runs/{workflow_run_id}/stream?last_seq=0` 订阅已有事件总线，与执行任务完全解耦：

- **SSE 断开不影响执行**：后台任务继续运行，事件写入数据库
- **重连无丢事件**：采用"先订阅、再回放、去重"策略（见下方流程），通过 `seq` 字段保证无事件丢失
- **多端订阅**：同一 `workflow_run_id` 可被多个 SSE 连接同时订阅
- **前端实现**：一期不使用浏览器原生 `EventSource`，而使用支持自定义请求头的
  fetch-based SSE 客户端；订阅请求通过
  `Authorization: Bearer <access_token>` 头携带鉴权信息

**重连无丢事件流程**：

```text
① 服务端先将 SSE 连接注册到 EventBus（实时流开始缓冲）
② 查 observability_events 表 WHERE seq > last_seq，按 seq 升序回放历史
③ 历史回放完毕，开始 drain 实时缓冲队列
④ 每条 SSE 事件携带 id: <seq>，客户端据此去重（seq ≤ 已收到最大 seq 则跳过）
```

> 关键点：步骤 ① 在 ② 之前，保证回放期间产生的新事件不会丢失（最多重复，由客户端 `seq` 去重）。首次连接传 `last_seq=0`，重连传上一次收到的最大 `seq`。

### 14.3 进程内事件总线

```python
# engine/events.py
_CLOSE_SENTINEL: object = object()  # 关闭信号哨兵，用于通知 consume() 退出


class EventBus:
    """进程内广播，一期用 asyncio.Queue；二期替换为 Redis Pub/Sub。"""
    _channels: dict[str, list[asyncio.Queue]] = {}

    async def publish(self, workflow_run_id: str, event: dict) -> None:
        for q in self._channels.get(workflow_run_id, []):
            await q.put(event)

    def register(self, workflow_run_id: str) -> asyncio.Queue:
        """同步注册订阅队列（立即生效）。
        必须在 replay_history() 开始之前调用，确保回放期间产生的新事件也被缓冲。
        """
        q: asyncio.Queue = asyncio.Queue()
        self._channels.setdefault(workflow_run_id, []).append(q)
        return q

    async def consume(self, q: asyncio.Queue) -> AsyncIterator[dict]:
        """从已注册队列中消费事件，直到收到关闭哨兵。"""
        while True:
            event = await q.get()
            if event is _CLOSE_SENTINEL:
                break
            yield event

    def unregister(self, workflow_run_id: str, q: asyncio.Queue) -> None:
        """注销订阅队列（在 finally 块中调用）。"""
        self._channels[workflow_run_id].remove(q)

    async def close_channel(self, workflow_run_id: str) -> None:
        for q in self._channels.get(workflow_run_id, []):
            await q.put(_CLOSE_SENTINEL)
```

### 14.4 运行状态机

| 状态 | 触发条件 |
|------|----------|
| `pending` | 记录刚创建，后台任务尚未启动 |
| `running` | 后台任务开始执行 |
| `completed` | 所有 step 完成 |
| `failed` | 任一 step `fail_workflow` 触发 |
| `cancelled` | 用户主动取消 |
| `interrupted` | 服务重启时遗留 |

### 14.5 取消

`POST /api/workflows/runs/{workflow_run_id}/cancel` — 一期支持：

- 向事件总线发送取消信号（`cancel_token`），执行器在每轮 step 开始前检查
- 当前 step 完成后停止，不中断正在运行的 Department
- `workflow_runs.status` 更新为 `cancelled`

### 14.6 服务重启处理

服务启动时（FastAPI lifespan）检查数据库中状态为 `running` 或 `pending` 的记录，统一标记为 `interrupted`。不自动恢复，由用户在运行历史页面手动重试。

### 14.7 升级路径（二期）

| 一期 | 二期替换 |
|------|----------|
| `asyncio.create_task` | Redis Queue + Worker 进程 |
| 进程内 `EventBus` | Redis Pub/Sub |
| 单实例 SSE | 多实例 SSE 广播（通过 Redis） |

接口层（`POST /run`、`GET /stream`、`POST /cancel`）不变，只替换底层实现。

如果二期以后出现以下场景，再真正拆分运行时 `run_id`：

- 一个 `workflow_run_id` 下派生多次子执行（如子图、补偿、局部重试）
- 同一次持久化运行需要切换多个执行引擎 / worker
- 需要区分"用户看到的运行记录"与"系统内部调度实例"

推荐演进方式：

1. 保留 `workflow_runs.id` 作为 API 与数据库主键，对外仍叫 `workflow_run_id`
2. 新增独立运行时字段，如 `runtime_run_id` / `parent_runtime_run_id`
3. EventBus、worker、调度链路内部使用 `runtime_run_id`
4. `observability_events` 同时记录 `workflow_run_id` 和 `runtime_run_id`，保证既能按用户视角聚合，也能按内部执行实例排障

---

## 15. 用户主线与产品流程

产品主界面围绕五条用户主线组织：

```text
创建 Agent → 组建 Department → 构建 Workflow → 运行 Workflow → 查看报告
```

运行 Workflow 页面支持流式输出实时展示（按 Department 分区显示成员执行进度）。

页面布局细节在前端设计阶段确定，当前文档不约束具体分区方式。

补充一条编辑主线（第二阶段）：

```text
进入 Agent 编辑页 → 右侧 Guidance Copilot 多轮对话 → 生成候选草稿
→ 用户点击“应用到 Guidance Prompt” → 左侧微调 → 保存 Agent
```

这条主线的目标不是替代用户编辑，而是降低写作门槛、缩短 prompt 打磨时间，同时保留人工确认。

---

## 16. 可观测性设计

> **阶段说明**：一期实现 SSE 事件推送和 `observability_events` 表写入。`agent_runs` 表在第二阶段补充。

### 16.1 设计原则

> 优先复用 `LangGraph` / `LangSmith` 已有能力，业务侧只补充结构化事件与结果留档，不改主执行链。

具体约束：
- 不把日志塞进 graph state
- 不让日志系统驱动执行
- 不默认保存完整 prompt / 工具载荷 / state 快照
- 业务事件只记录关键阶段变化
- 结果留档复用 `final_result`

### 16.2 两条观测管道

#### 管道 A：实时（SSE → UI）

```yaml
sse_events:
  - type: workflow.step_changed
    payload: { step_id, status, department_name }
  - type: department.phase_changed
    payload: { department_id, phase, active_agent_id }
  - type: agent.started
    payload: { agent_id, agent_name, role, department_id }
  - type: agent.tool_calling
    payload: { agent_id, tool_name, args_summary }
  - type: agent.streaming_delta
    payload: { agent_id, delta_text }
  - type: agent.completed
    payload: { agent_id, output_preview }
  - type: doc.final_result.generating
    payload: { doc_type, department_id, streaming: true }
  - type: doc.final_result.completed
    payload: { doc_type, department_id, doc_id }
```

#### 管道 B：持久化（数据库 → 事后查阅）

持久化范围为 **§16.4 业务状态变更事件**（Workflow / Department / Agent 关键阶段切换）。  
高频 token 流事件（`agent.streaming_delta` 等）**仅走管道 A（SSE），不落库**，避免写放大。

### 16.3 三层可观测性

| 层级 | 依赖 | 观测内容 |
|------|------|---------|
| **框架层** | LangGraph / LangSmith | 节点执行、DAG 顺序、state 演化、trace、中断恢复 |
| **业务层** | 结构化事件 | Workflow/Department/Agent 关键阶段 + 上下文/工具调用 |
| **结果层** | 已有结果文档 | `final_result` + `data_attachments`，含流式生成状态 |

### 16.4 业务状态变更事件（管道 B 持久化集合）

以下**业务状态变更事件**同时通过 SSE（管道 A）推送和写入 `observability_events` 表（管道 B），只作为旁路记录。  
> **注意**：`agent.streaming_delta`、`agent.tool_result` 等高频 token 流事件**仅走 SSE，不落库**。

| 级别 | 事件 |
|------|------|
| Workflow | `started` / `step_started` / `step_completed` / `completed` / `failed` |
| Department | `started` / `phase_changed` / `member_completed` / `manager_finalize_started` / `completed` |
| Agent | `started` / `tool_calling` / `completed` |
| 文档 | `doc.final_result.generating` / `doc.final_result.completed` |

### 16.5 数据库表设计

> **一期最小集**：`workflow_runs` + `step_runs` + `result_docs` + `observability_events`。`agent_runs` 二期补充。

#### `workflow_runs`

| 字段 | 说明 |
|------|------|
| `id`, `thread_id`, `workflow_id` | 标识：`id = workflow_run_id`；`workflow_id` = Workflow 配置 ID；一期 `thread_id` 与 `workflow_run_id` 同值 |
| `user_id` | 发起运行的用户（FK → `users.id`） |
| `user_input` | 用户本次运行的原始请求文本（TEXT）。重试时原样使用 |
| `status`, `current_step_id` | 状态（完整状态机见 §14.4） |
| `config_snapshot_json` | 运行时完整配置快照（Collector / Agent / Department / Workflow 定义） |
| `started_at`, `ended_at` | 时间 |

#### `step_runs`

| 字段 | 说明 |
|------|------|
| `id`, `workflow_run_id`, `step_id` | 标识与关联 |
| `department_id` | 真实 Department id 或合成 id（`__auto_dept_{agent_id}`） |
| `agent_id` | 仅 `agent:` step 有值（nullable），用于溯源原始 Agent 引用 |
| `collector_id` | 仅隐藏 `__collector__` step 有值（nullable），用于溯源挂载的 Collector |
| `work_mode`, `status`, `manager_id` | 配置与状态 |
| `current_phase` | `collection` / `collaboration` / `manager_finalize` / `result_generation` / `completed` |
| `started_at`, `ended_at` | 时间 |

#### `agent_runs`（二期）

| 字段 | 说明 |
|------|------|
| `id`, `step_run_id`, `agent_id` | 标识与关联 |
| `role` | `member` / `manager` / `judge` |
| `status`, `input_summary`（200字内） | 状态与输入 |
| `output_text`, `tool_calls_json`, `token_usage_json` | 输出与细节 |
| `started_at`, `ended_at` | 时间 |

#### `observability_events`

| 字段 | 说明 |
|------|------|
| `id`, `workflow_run_id`, `step_run_id`?, `agent_run_id`? | 标识与关联 |
| `seq` | **单调递增序号**（BIGINT GENERATED ALWAYS AS IDENTITY / SQLite INTEGER + trigger）。用于重连去重与断点续传 |
| `event_type`, `level`, `message` | 事件内容 |
| `payload_json` | 摘要化结构化信息 |
| `created_at` | 时间 |

#### `result_docs`

| 字段 | 说明 |
|------|------|
| `id` | 主键 |
| `workflow_run_id` | 所属运行（FK → `workflow_runs.id`） |
| `step_run_id` | 所属 step（FK → `step_runs.id`，可选） |
| `source_type` | 产出来源类型：`department` / `agent` / `collector` |
| `source_id` | 产出来源 ID（Department、Agent 或 Collector 的业务 ID） |
| `doc_type` | `final_result` / `agent_output` / `data_attachment` |
| `title`, `summary`, `content` | 文档内容 |
| `created_at` | 时间 |

> **命名说明**：`source_type/source_id` 表示"哪个业务实体产出了此文档"，区别于资源表的 `owner_id`（表示"归属哪个用户"）。

> **数据一致性**：`final_result` 同时存在于 graph state 和 `result_docs` 表中。
> 一期双写正文，避免额外查询依赖。

### 16.6 UI 展示建议

四个主要视图（一期实现前三个）：

| 视图 | 内容 | 阶段 |
|------|------|------|
| **Workflow 视图** | DAG step 列表、执行位置、状态、文档入口 | 一期 |
| **Department 视图** | 成员完成情况、当前阶段、`final_result` | 一期 |
| **文档视图** | 最终文档、`final_result`、`data_attachment` | 一期 |
| **Agent 视图** | 输入摘要、工具调用、输出 | 二期 |

视图跳转：`Workflow → Department → Agent → 文档`，快捷路径：`Workflow → 文档`。

---

## 17. 错误处理与重试策略

五层错误处理，每层独立。

### 17.1 LLM 调用层

```yaml
llm_call:
  retry: { max_attempts: 3, strategy: exponential_backoff }
  retryable_errors: [timeout, rate_limit, server_error_5xx]
  on_exhausted: mark_agent_failed → propagate_to department
```

### 17.2 工具调用层

```yaml
tool_call:
  retry: { max_attempts: 2, strategy: fixed_interval(2s) }
  retryable_errors: [timeout, connection_error]
  on_exhausted: return_tool_unavailable → LLM 可换工具或跳过
```

### 17.3 Agent 层

Agent 标记 failed 后，manager 在收口时看到失败信息，自行决定能否基于其他成员结果完成收口。Manager 也失败则 Department 标记 failed。

### 17.4 Department 层

| 策略 | 说明 | 阶段 |
|------|------|------|
| `fail_workflow`（默认） | 终止 Workflow | 一期 |
| `skip_and_continue` | 跳过，下游收到占位结果包 | 一期 |
| `retry_department` | checkpoint 回滚重试（max 1次） | 二期 |

```yaml
steps:
  - id: data_research
    department: data_research_dept
    on_failure: fail_workflow       # 数据搜集必须成功
  - id: research
    department: research_dept
    on_failure: skip_and_continue   # 研究失败可继续辩论
  - id: debate
    department: debate_dept
    on_failure: fail_workflow
  - id: risk
    department: risk_dept
    on_failure: fail_workflow
```

### 17.5 错误级联链

```text
LLM 失败 → 重试 3 次 → 耗尽 → mark_agent_failed
工具失败 → 重试 2 次 → 耗尽 → return_tool_unavailable → LLM 调整
Agent failed → Department 协作继续 → Manager 收口时注入 "[成员 X 失败]"
            → Manager 也失败 → Department failed
Department failed → 查 on_failure 策略 → fail_workflow / skip_and_continue / retry（二期）
```

关键规则：
- Agent 失败不自动终止 Department → 交给 Manager 决定
- 工具失败不自动终止 Agent → LLM 自行调整
- Department 失败范围由 Workflow 配置决定
- Manager 失败 = Department 失败

**Collector 失败规则（一期）**：

- Collector 视为固定首节点，默认策略为 `fail_workflow`
- Collector 成功后才允许后续用户 step 开始执行
- 二期如需支持“部分数据继续”，再引入 Collector 专用失败策略

---

## 18. 实现阶段规划

### 18.0 数据库表阶段真值表

> 本表为唯一权威来源（single source of truth）。各章节、dev-plan 若与此表冲突，以此表为准。

| 表名 | 阶段 | 承担职责 |
|------|------|----------|
| `collectors` | **一期增强** | Workflow 前置数据准备器：用户 guidance_prompt、模型配置、工具池、Collector 专属工具 |
| `workflow_runs` | **一期** | Workflow 执行记录：状态机（pending / running / completed / failed / cancelled / interrupted）、触发者、user_input、config_snapshot、起止时间戳 |
| `step_runs` | **一期增强** | Step 级执行快照：执行阶段（current_phase）、状态、执行节点（department_id / agent_id / collector_id）、起止时间戳；输出文档经由 result_docs 独立存储，Agent 级 retry 计数由二期 agent_runs 承担 |
| `result_docs` | **一期增强** | 运行期产出物存储：`doc_type`（`final_result` / `data_attachment` / `agent_output`）× `source_type`（`department` / `agent` / `collector`），通过 `workflow_run_id` + `step_run_id` + `source_id` 完整溯源 |
| `observability_events` | **一期** | 旁路事件流：工具调用、阶段事件、SSE 推送原料；插入即可，不阻塞主流程 |
| `agent_runs` | **二期** | Agent 级执行详情：token 用量、LLM 调用链、完整 ReAct 轨迹，供调试面板与成本分析使用 |
| `llm_configs` | **二期** | LLM 模型配置：provider、model、API Key（加密）、参数；供 Agent 引用，支持连通性测试 |
| `mcp_servers` | **二期** | MCP Server 注册信息：transport、地址、已发现工具快照；供 Agent 引用，支持测试与工具调试 |
| `api_tools` | **二期** | API 工具定义：HTTP 模板、参数 Schema、认证配置；运行时包装为 BaseTool，支持测试调用 |

---

### 18.1 Department 内部实现阶段

**第一阶段**：纯 Python 编排

- 流式输出通过 LLM `stream()` 实现
- HITL 只支持 Workflow step 级别
- checkpointer 不覆盖 Department 内部状态

**第二阶段**：迁移为 LangGraph 子图

- 获得原生 checkpoint、HITL、`stream_events`
- Department 内部每个协作步骤可作为子图节点追踪
- `interrupt()` 可用于审阅、修订等场景

二期触发条件（满足任一）：
- 一期至少 2 条 Workflow 生产环境稳定运行
- 出现 Department 内部 HITL 需求
- 需要 Department 内部 checkpoint 恢复

### 18.2 可观测性落地顺序

| 顺序 | 内容 | 阶段 |
|------|------|------|
| 1 | 数据库表：`collectors` + `workflow_runs` + `step_runs` + `result_docs` | 一期增强 |
| 2 | 数据库表：`observability_events` | 一期 |
| 3 | SSE 实时推送 | 一期 |
| 4 | UI：Workflow 视图 + Department 视图 + 文档视图 | 一期 |
| 5 | 数据库表：`agent_runs` | 二期 |
| 6 | UI：Agent 视图 + 调试面板 | 二期 |

### 18.3 工作模式实现顺序

| 阶段 | 模式 |
|------|------|
| 一期 | `sequential` + `debate` |
| 二期 | `board_collaboration` / `roundtable` / `sequential_review` |

---

## 19. 设计优势与明确不做的事

### 19.1 优势

| 优势 | 说明 |
|------|------|
| **用户心智统一** | 用户只理解分析师、Collector、部门、工作流 |
| **Department 抽象成立** | 内部封装，对外 `final_result` + `data_attachments` 稳定交付 |
| **主流转简单** | 下游只看上游最新结果包，不被内部过程淹没 |
| **数据不丢失** | 采集分离 + `data_attachments` 独立传递 |
| **工具边界更清晰** | 基础工具优先在 Collector 阶段消费，后续节点默认少带工具 |
| **自由度保留** | 历史读取（`upstream_results`）+ 数据库完整观测记录 |
| **工作模式可扩展** | `WorkMode` 接口 + 注册表，新增模式不动外层 |
| **错误可控** | 五层独立处理，按 step 可配置策略 |

### 19.2 明确不做的事

- 不做双文档发布模型（用 `data_attachments` 替代）
- 不做 protocol 字段级 DSL
- 不让下游默认读取上游全部内部过程
- 不让用户直接配置复杂状态结构
- 不在一期做按 step 动态工具授权
- 不引入独立上下文框架层
- 不在一期把 Department 内部做成 LangGraph 子图
- 不做可见性隔离机制（用上下文注入替代）
- 不做配置热更新（运行中使用启动时快照）

> 优先级：先把 Department 对外发布和 Workflow 流转主链打通。

---

## 20. 结论

1. 用户模型：`Agent / Collector / Department / Workflow`
2. Workflow 外层：`LangGraph` DAG 串联 step，支持并行（`Send()` + reducer）
3. 若 Workflow 挂载 Collector，运行时先注入隐藏首节点 `__collector__`
4. 单个 Agent step 运行时自动包装为单人 Department，走简化路径
5. Department 协作完成后 manager 收口，一次 LLM 整理生成 `final_result`
6. debate 模式 judge / manager 角色分离
7. `final_result` 是正式结果文档 + 下游默认消费对象
8. `data_attachments` 可选结构化附件，系统从工具调用返回中自动收集
9. `latest_upstream_results` 由调度层根据 topology 计算注入（局部变量）；挂载 Collector 时默认含 `__collector__`
10. `upstream_results` 保存完整历史结果包池（reducer 合并并行分支）
11. 基础工具可在 Collector 阶段先消费，并通过 `exclusive_tool_sources` 从后续节点剥离
12. Workflow 最终输出 = DAG 终端节点结果包集合
13. 错误五层分治，Collector 默认 `fail_workflow`
14. `WorkMode` 接口扩展，注册即可用
15. Department 内部一期纯 Python，二期 LangGraph 子图
16. Department 内部状态和中间产物只写数据库
17. 每次 Workflow 运行启动时快照完整配置
18. **Agent 采用自实现 ReAct 循环**，直接控制工具调用、data_attachments 收集、流式事件
19. **Agent 工具来源三类统一**：本地 Tool + MCP Server + Skill Pack，运行时统一解析为 `list[BaseTool]`
20. **配置支持 YAML 描述**：YAML 是标准交换格式，数据库是运行时唯一数据源，通过 import/export 桥接
21. **支持 7 种 LLM 提供商**：OpenAI、Anthropic、DeepSeek、千问（DashScope）、Gemini、LiteLLM（100+ 模型统一接口）、OpenAI 兼容（通用）
22. **数据库 PG/SQLite 兼容**：自定义 JSONType 适配器，PG 用 JSONB + GIN 索引，SQLite 用 JSON（TEXT 底层）
23. **多用户资源隔离**：账密登录 + JWT 认证，Admin/Member 双角色，所有资源表带 `owner_id` 外键
24. **运行生命周期**：后台任务 + 进程内事件总线，执行与 SSE 订阅解耦，支持取消和重连补历史
25. **Model 管理**：LLM 配置集中管理，支持加密存储 API Key、连通性测试，Agent 创建时从已配置列表选择
26. **MCP 管理**：MCP Server 集中注册，支持测试连接、工具发现、单工具调试，Agent 按需选择工具
27. **API 工具管理**：用户可通过 HTTP API 模板定义自定义工具，支持测试调用，运行时包装为 BaseTool

> Workflow 外层按 LangGraph DAG 串联 step，统一落成 Department 执行节点；
> Department 内部按 WorkMode 接口协作并输出结果包（`final_result` + 可选 `data_attachments`）；
> 结果包通过 graph state 流转，下游只消费调度层注入的 `latest_upstream_results`；
> Agent 通过自实现 ReAct 循环执行，工具来源多源统一，配置支持 YAML 与 API 双轨管理。

---

## 21. 认证授权与资源归属

### 21.1 设计目标

系统从一期开始支持多用户，确保：

1. 每个用户的 Agent / Collector / Department / Workflow 互相隔离
2. Admin 可管理所有用户和资源
3. 认证实现简单可靠，不过度设计

### 21.2 用户模型

```python
class User(Base):
    __tablename__ = "users"

    id: Mapped[str]                     # UUID
    username: Mapped[str]               # 唯一，登录标识
    email: Mapped[str | None]           # 可选
    hashed_password: Mapped[str]        # bcrypt 哈希
    role: Mapped[str]                   # "admin" | "member"
    is_active: Mapped[bool]             # 是否启用
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]
```

**首个注册用户自动成为 Admin**，后续注册默认为 Member。

### 21.3 认证流程

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/auth/register` | POST | 创建用户（首个用户自动 admin） |
| `/api/auth/login` | POST | 验证账密，返回 access_token + refresh_token |
| `/api/auth/refresh` | POST | 用 refresh_token 换新 access_token |
| `/api/auth/me` | GET | 获取当前用户信息 |

**Token 策略**：

| Token | 有效期 | 存储 | 传输方式 |
|-------|--------|------|----------|
| access_token | 30 分钟 | **前端 JS 内存**（非 localStorage，防 XSS） | `Authorization: Bearer <token>` 请求头 |
| refresh_token | 7 天 | **HttpOnly Cookie**（`SameSite=Strict`，防 CSRF） | 浏览器自动携带，仅 `/api/auth/refresh` 端点读取 |

> 一期明确走 `Authorization: Bearer` 方案：前端在内存中持有 access_token，每次请求在请求头注入；页面刷新时通过 refresh_token（HttpOnly Cookie）静默续签，拿到新 access_token 后写回内存。不做 Session Cookie 方案，避免 CSRF 防护额外复杂度。
> 由于浏览器原生 `EventSource` 不支持自定义请求头，SSE 订阅同样采用
> fetch-based SSE 客户端库发起，从而复用统一的 Bearer 鉴权链路。

JWT payload: `{ sub: user_id, role: "admin" | "member", exp }`

**密码安全**：`bcrypt` 哈希，不存明文，不可逆。

### 21.4 权限模型

采用简单双角色（Admin / Member），不引入 RBAC 权限矩阵：

| 操作 | Admin | Member |
|------|-------|--------|
| CRUD 自己的 Agent / Collector / Department / Workflow | ✅ | ✅ |
| 查看/修改/删除他人资源 | ✅ | ❌ |
| 运行自己的 Workflow | ✅ | ✅ |
| 查看所有运行历史 | ✅ | 仅自己发起的 |
| 用户管理（启用/禁用/改角色） | ✅ | ❌ |
| YAML 导入 | ✅（全局） | ✅（仅归属自己） |
| YAML 导出 | ✅（任意） | ✅（仅自己的资源） |

### 21.5 资源归属

所有资源表添加 `owner_id` 外键指向 `users.id`：

```python
class Agent(Base):
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    # ... 其他字段

class Collector(Base):
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)

class Department(Base):
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)

class Workflow(Base):
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
```

`workflow_runs` 表记录 `user_id`（谁发起的运行），区别于 Workflow 本身的 `owner_id`。

**查询过滤**：Repository 层所有查询默认加 `WHERE owner_id = :current_user_id`，Admin 角色跳过此过滤。

### 21.6 实现要点

1. **FastAPI 依赖注入**：`Depends(get_current_user)` 注入当前用户到每个 API 端点
2. **Admin 守卫**：`Depends(require_admin)` 保护管理接口
3. **密码依赖**：`passlib[bcrypt]`（密码哈希）+ `python-jose[cryptography]`（JWT 签发/验证）
4. **配置项**：`SECRET_KEY`（JWT 签名密钥）、`ACCESS_TOKEN_EXPIRE_MINUTES`、`REFRESH_TOKEN_EXPIRE_DAYS`
5. **YAML 导入归属**：导入的资源自动归属为操作者；Admin 可通过参数指定归属用户

---

## 22. 资源管理体系

> **版本说明**：本章定义 Model 管理、MCP 管理、Tools（API 工具）管理三个模块的设计。三者均属于二期功能。

一期中，Agent 的模型配置和工具来源均采用**内联声明方式**（创建 Agent 时手动填写 provider、model、base_url，或直接写 MCP URI）。随着使用规模扩大，需要集中管理这些可复用资源，提供测试、调试、按需引用的能力。

### 22.1 设计目标

1. **Model 管理**：用户可预配置多个 LLM 模型，创建 Agent 时从已配置模型列表中选择，支持连通性测试
2. **MCP 管理**：用户可集中注册 MCP Server，测试连接并发现可用工具，创建 Agent 时按需选择 MCP Server 及其工具
3. **Tools 管理**：用户可通过 API 定义（HTTP 请求模板）创建自定义工具，支持测试调用，Agent 可引用这些 API 工具

三个模块的共同原则：

- **集中配置，按需引用** — 资源在管理页面统一配置，Agent 创建时引用
- **测试先行** — 每种资源都支持配置后立即测试，降低运行时才发现配置错误的概率
- **向后兼容** — 一期的内联配置方式继续支持，管理模块为可选增强
- **资源归属隔离** — 遵循 §21 的 owner_id 归属机制，每个用户管理自己的资源

### 22.2 Model 管理

#### 22.2.1 概述

LLM 模型配置从 Agent 内联提升为独立管理实体。用户在 Model 管理页面添加模型配置（provider、model、API Key 等），测试连通性，然后在创建 Agent 时从已配置列表中选择。

#### 22.2.2 数据模型

```python
class LLMConfig(Base):
    __tablename__ = "llm_configs"

    id: Mapped[str]                       # UUID
    name: Mapped[str]                     # 用户自定义名称，如 "GPT-4o 主力" "千问-Flash"
    provider: Mapped[str]                 # openai / anthropic / deepseek / dashscope / gemini / litellm / openai_compatible
    model: Mapped[str]                    # 模型名称，如 gpt-4o、qwen3.5-flash
    base_url: Mapped[str | None]          # API 地址（openai_compatible 必填，其他可选覆盖）
    api_key_encrypted: Mapped[str | None] # 加密存储的 API Key（优先级高于环境变量）
    api_key_env: Mapped[str | None]       # 环境变量名（如 DASHSCOPE_API_KEY），api_key_encrypted 为空时回退
    temperature: Mapped[float]            # 默认 0.3
    max_tokens: Mapped[int]              # 默认 4096
    extra_params: Mapped[dict | None]     # JSONType，额外参数（如 top_p、frequency_penalty）
    is_active: Mapped[bool]               # 是否可用
    owner_id: Mapped[str]                 # FK → users.id
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]
```

**API Key 安全策略**：

| 方式 | 说明 | 优先级 |
|------|------|--------|
| `api_key_encrypted` | 数据库加密存储，AES-256-GCM 加密，密钥来自 `SECRET_KEY` | 最高 |
| `api_key_env` | 环境变量名，运行时从环境读取 | 次之 |
| Provider 默认环境变量 | `PROVIDER_REGISTRY` 中的 `default_api_key_env` | 兜底 |

> API Key 在数据库中加密存储，API 返回时脱敏显示（仅显示前 4 + 后 4 位）。加密密钥复用现有 `SECRET_KEY`。

#### 22.2.3 API 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/llm-configs` | POST | 创建 LLM 配置 |
| `/api/llm-configs` | GET | 列表（支持按 provider 过滤） |
| `/api/llm-configs/{id}` | GET | 详情（API Key 脱敏） |
| `/api/llm-configs/{id}` | PUT | 更新 |
| `/api/llm-configs/{id}` | DELETE | 删除（被 Agent 引用时拒绝删除） |
| `/api/llm-configs/{id}/test` | POST | 连通性测试 |

#### 22.2.4 连通性测试

测试端点发送一个最小化的 Chat Completion 请求验证配置有效性：

```python
async def test_llm_config(config: LLMConfig) -> TestResult:
    """发送简单请求验证 LLM 配置连通性"""
    model = create_chat_model_from_config(config)
    try:
        response = await model.ainvoke([HumanMessage(content="hi")])
        return TestResult(
            success=True,
            latency_ms=elapsed,
            model_response=response.content[:100],
        )
    except Exception as e:
        return TestResult(
            success=False,
            error_type=type(e).__name__,
            error_message=str(e),
        )
```

测试结果包含：成功/失败、响应延迟、错误类型（认证失败 / 模型不存在 / 网络超时等）。

#### 22.2.5 Agent 模型选择

Agent 的 `model_config` 扩展为支持两种模式：

```python
class ModelConfig(TypedDict, total=False):
    # 模式一：引用已配置 LLM（推荐）
    llm_config_id: str             # 引用 llm_configs 表中的配置

    # 模式二：内联配置（向后兼容）
    provider: str
    model: str
    temperature: float
    max_tokens: int
    base_url: str | None
    api_key_env: str | None
```

**解析优先级**：`llm_config_id` 存在时优先使用，忽略内联字段。运行时配置快照中保留完整解析后的模型参数（不含明文 API Key）。

**前端交互**：Agent 创建/编辑表单中，LLM 选择改为下拉列表（从 `/api/llm-configs` 获取），同时保留"自定义配置"选项供高级用户使用。

### 22.3 MCP 管理

#### 22.3.1 概述

MCP Server 从 Agent 内联声明提升为独立管理实体。用户在 MCP 管理页面注册 MCP Server，测试连接并发现可用工具，然后在创建 Agent 时选择 MCP Server 并按需挑选其中的工具。

#### 22.3.2 数据模型

```python
class MCPServer(Base):
    __tablename__ = "mcp_servers"

    id: Mapped[str]                       # UUID
    name: Mapped[str]                     # 用户自定义名称，如 "财报 MCP" "新闻聚合 MCP"
    description: Mapped[str | None]       # 用途说明
    transport_type: Mapped[str]           # "sse" | "streamable_http" | "stdio"
    # 连接配置（按 transport_type 不同，使用不同字段）
    uri: Mapped[str | None]               # SSE / Streamable HTTP 模式的服务地址
    command: Mapped[str | None]           # stdio 模式的启动命令
    args_json: Mapped[list | None]             # JSONType，stdio 模式的命令参数
    env_encrypted: Mapped[str | None]          # 加密后的环境变量 JSON
    headers_encrypted: Mapped[str | None]      # 加密后的 HTTP 请求头 JSON
    discovered_tools_json: Mapped[list | None] # JSONType，上次发现的工具列表快照 [{ name, description, input_schema }]
    last_tested_at: Mapped[datetime | None]
    last_test_success: Mapped[bool | None]
    is_active: Mapped[bool]
    owner_id: Mapped[str]                 # FK → users.id
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]
```

#### 22.3.3 API 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/mcp-servers` | POST | 注册 MCP Server |
| `/api/mcp-servers` | GET | 列表 |
| `/api/mcp-servers/{id}` | GET | 详情（含已发现的工具列表） |
| `/api/mcp-servers/{id}` | PUT | 更新配置 |
| `/api/mcp-servers/{id}` | DELETE | 删除（被 Agent 引用时拒绝删除） |
| `/api/mcp-servers/{id}/test` | POST | 测试连接 + 发现工具 |
| `/api/mcp-servers/{id}/tools` | GET | 返回已发现的工具列表（从缓存读取） |

#### 22.3.4 测试与工具发现

测试端点连接 MCP Server，调用 `list_tools()` 发现可用工具，并将结果缓存到 `discovered_tools_json` 字段。测试失败时仅更新测试状态，不清空上一次成功的工具快照：

```python
async def test_mcp_server(server: MCPServer) -> MCPTestResult:
    """连接 MCP Server，发现可用工具"""
    try:
        async with create_mcp_client(server) as client:
            tools = await client.list_tools()
            # 缓存发现的工具列表
            server.discovered_tools_json = [
                {"name": t.name, "description": t.description, "input_schema": t.inputSchema}
                for t in tools
            ]
            server.last_tested_at = utcnow()
            server.last_test_success = True
            return MCPTestResult(
                success=True,
                tools_count=len(tools),
                tools=[...],
            )
    except Exception as e:
        server.last_test_success = False
        return MCPTestResult(success=False, error_message=str(e))
```

#### 22.3.5 MCP 调试能力

除了连接测试，MCP 管理还提供工具级调试：

| 调试操作 | 说明 |
|---------|------|
| **连接测试** | 验证 MCP Server 可达、协议兼容 |
| **工具发现** | 列出所有工具及其 schema |
| **单工具调试** | 选择某个工具，输入参数，调用并查看返回结果 |

单工具调试端点：

```
POST /api/mcp-servers/{id}/tools/{tool_name}/invoke
Body: { "args": { ... } }
```

用户在 MCP 管理页面可以：选择一个已发现的工具 → 填写参数 → 点击"调试" → 查看返回结果和耗时。

#### 22.3.6 Agent 工具选择

Agent 的 `tool_sources` 中 MCP 类型扩展为支持引用已注册 MCP Server：

```python
class MCPServerSource(TypedDict):
    type: Literal["mcp"]
    mcp_server_id: str | None        # 引用 mcp_servers 表中的配置（二期推荐）
    uri: str | None                  # 直接指定 URI（一期方式，向后兼容）
    tools: list[str] | None
```

**前端交互**：Agent 创建/编辑表单中，MCP 工具选择流程：

1. 从已注册 MCP Server 列表中选择一个或多个 Server
2. 展开每个 Server 的已发现工具列表（从 `discovered_tools_json` 读取）
3. 默认使用该 Server 的全部工具；只有在用户切换到“自定义工具”时才勾选子集
4. 保存时写入 `tool_sources: [{ type: "mcp", mcp_server_id: "xxx", tools: null }]` 或指定原始工具名列表

#### 22.3.7 MCP 连接生命周期（与一期保持一致）

MCP Server 连接绑定到 Workflow 运行：启动时根据 Agent 配置建立连接，运行结束后断开。管理页面的测试/调试使用独立的短连接，不影响运行中的 Workflow。

### 22.4 Tools 管理（API 工具）

#### 22.4.1 概述

系统支持用户以 HTTP API 形式接入自定义工具。用户在 Tools 管理页面定义 API 工具（URL、请求方式、参数模板等），测试调用结果，然后在创建 Agent 时引用。运行时系统将 API 工具包装为 LangChain `BaseTool`，Agent 透明调用。

#### 22.4.2 数据模型

```python
class APITool(Base):
    __tablename__ = "api_tools"

    id: Mapped[str]                       # UUID
    name: Mapped[str]                     # 工具名称（LLM 调用时使用），如 "get_stock_price"
    description: Mapped[str]              # 工具描述（LLM 判断何时调用的依据）
    method: Mapped[str]                   # HTTP 方法：GET / POST / PUT / DELETE
    url: Mapped[str]                      # 请求 URL，支持路径参数模板如 https://api.example.com/stocks/{symbol}
    headers: Mapped[dict | None]          # JSONType，请求头（如 Content-Type、自定义认证头）
    query_params: Mapped[dict | None]     # JSONType，固定查询参数（如 api_key，与用户输入参数合并）
    body_template: Mapped[str | None]     # 请求体模板（JSON 字符串，支持参数占位符 {param_name}）
    params_schema: Mapped[dict]           # JSONType，工具输入参数 JSON Schema（LLM 传参依据）
    response_extract: Mapped[str | None]  # 响应提取表达式（JSONPath 或 jq 语法），为空则返回完整响应体
    auth_type: Mapped[str | None]         # 认证类型：none / bearer / api_key / basic
    auth_config: Mapped[dict | None]      # JSONType，认证配置（如 { "token_env": "MY_API_KEY" } 或 { "header": "X-API-Key", "key_env": "MY_KEY" }）
    timeout_seconds: Mapped[int]          # 请求超时，默认 30
    is_data_source: Mapped[bool]          # 是否标记为数据源工具（返回值自动收集为 data_attachments）
    data_type: Mapped[str | None]         # 数据类型（is_data_source=True 时有效）：table / text / list / json
    is_active: Mapped[bool]
    owner_id: Mapped[str]                 # FK → users.id
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]
```

#### 22.4.3 参数模板与占位符

API 工具通过 `params_schema` 定义 LLM 可传入的参数，参数值通过占位符注入到 URL、请求体和查询参数中：

```python
# 示例：获取股票实时行情的 API 工具
api_tool = {
    "name": "get_realtime_quote",
    "description": "获取指定股票的实时行情数据，包括当前价格、涨跌幅、成交量",
    "method": "GET",
    "url": "https://api.example.com/v1/stocks/{symbol}/quote",
    "headers": {"Accept": "application/json"},
    "query_params": {"fields": "price,change,volume"},
    "params_schema": {
        "type": "object",
        "properties": {
            "symbol": {"type": "string", "description": "股票代码，如 000001"}
        },
        "required": ["symbol"]
    },
    "response_extract": "$.data",
    "auth_type": "api_key",
    "auth_config": {"header": "X-API-Key", "key_env": "STOCK_API_KEY"},
    "is_data_source": True,
    "data_type": "json",
}
```

**占位符解析规则**：

1. URL 中的 `{param_name}` → 替换为参数值
2. `body_template` 中的 `{param_name}` → 替换为参数值
3. `query_params` 与 LLM 传入的参数合并（LLM 参数优先）

#### 22.4.4 API 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/tools` | POST | 创建 API 工具 |
| `/api/tools` | GET | 列表 |
| `/api/tools/{id}` | GET | 详情 |
| `/api/tools/{id}` | PUT | 更新 |
| `/api/tools/{id}` | DELETE | 删除（被 Agent 引用时拒绝删除） |
| `/api/tools/{id}/test` | POST | 测试调用 |

#### 22.4.5 测试调用

测试端点接收用户提供的参数，执行 HTTP 请求并返回完整调试信息：

```python
async def test_api_tool(tool: APITool, test_args: dict) -> APIToolTestResult:
    """使用用户提供的参数测试 API 工具"""
    resolved_url = resolve_template(tool.url, test_args)
    resolved_body = resolve_template(tool.body_template, test_args) if tool.body_template else None

    try:
        async with httpx.AsyncClient(timeout=tool.timeout_seconds) as client:
            response = await client.request(
                method=tool.method,
                url=resolved_url,
                headers={**tool.headers, **resolve_auth_headers(tool)},
                json=json.loads(resolved_body) if resolved_body else None,
            )
            extracted = extract_response(response.text, tool.response_extract)
            return APIToolTestResult(
                success=response.is_success,
                status_code=response.status_code,
                latency_ms=elapsed,
                response_raw=response.text[:2000],
                response_extracted=extracted[:2000] if extracted else None,
            )
    except Exception as e:
        return APIToolTestResult(success=False, error_message=str(e))
```

测试结果包含：HTTP 状态码、响应延迟、原始响应体（截断）、提取后的结果。用户可据此调整 URL、参数、响应提取表达式。

#### 22.4.6 运行时包装

API 工具在运行时包装为 LangChain `BaseTool`，Agent 透明调用：

```python
class DynamicAPITool(BaseTool):
    """将 api_tools 表中的配置包装为 LangChain BaseTool"""
    name: str
    description: str
    args_schema: type[BaseModel]        # 从 params_schema 动态生成

    api_tool_config: APIToolConfig       # 内部配置

    async def _arun(self, **kwargs) -> str:
        url = resolve_template(self.api_tool_config.url, kwargs)
        # ... 执行 HTTP 请求，提取结果
        return extracted_result
```

`is_data_source` 和 `data_type` 属性自动传递到包装后的 `BaseTool`，与本地 `@data_source_tool` 行为一致：

- `is_data_source=True` → Agent 执行器在 ReAct 循环中自动收集返回值为 `DataAttachment`
- 无需修改 Agent 执行器逻辑

#### 22.4.7 Agent 工具选择

Agent 的 `tool_sources` 新增 `api` 类型：

```python
class APIToolRef(TypedDict):
    type: Literal["api"]
    api_tool_id: str                  # 引用 api_tools 表中的工具
```

**运行时解析**：`resolve_tool_sources()` 函数扩展，`api` 类型从数据库查询配置后包装为 `DynamicAPITool`，与 `local` 和 `mcp` 统一返回 `list[BaseTool]`。

### 22.5 更新后的工具来源体系

整合三种来源后的完整 `tool_sources` 定义：

```python
ToolSource = LocalTool | MCPServerRef | MCPServerInline | APIToolRef | SkillPack

class LocalTool(TypedDict):
    type: Literal["local"]
    name: str                          # 工具注册表中的名称

class MCPServerRef(TypedDict):
    type: Literal["mcp"]
    mcp_server_id: str                 # 引用已注册 MCP Server（二期推荐）
    tools: list[str] | None            # None = 该 server 所有工具

class MCPServerInline(TypedDict):
    type: Literal["mcp"]
    uri: str                           # 直接指定 URI（一期方式，向后兼容）
    tools: list[str] | None

class APIToolRef(TypedDict):           # 二期
    type: Literal["api"]
    api_tool_id: str                   # 引用已注册 API 工具

class SkillPack(TypedDict):            # 远期
    type: Literal["skill"]
    skill_id: str
```

**运行时统一解析**：所有 `tool_sources` 统一解析为 `list[BaseTool]`，Agent 执行器不感知来源差异：

```python
async def resolve_tool_sources(
    tool_sources: list[ToolSource],
    session: AsyncSession,
) -> list[BaseTool]:
    tools = []
    for source in tool_sources:
        match source["type"]:
            case "local":
                tools.append(tool_registry.get(source["name"]))
            case "mcp":
                if "mcp_server_id" in source:
                    server = await get_mcp_server(session, source["mcp_server_id"])
                    tools.extend(await load_mcp_tools(server, source.get("tools")))
                else:
                    tools.extend(await load_mcp_tools_by_uri(source["uri"], source.get("tools")))
            case "api":
                api_tool = await get_api_tool(session, source["api_tool_id"])
                tools.append(wrap_as_langchain_tool(api_tool))
            case "skill":
                tools.extend(await load_skill_tools(source["skill_id"]))
    return tools
```

### 22.6 前端页面

#### 22.6.1 Model 管理页

| 功能区 | 说明 |
|--------|------|
| **列表** | 展示已配置的 LLM，按 provider 分组或筛选，显示名称、provider、model、最近测试状态 |
| **创建/编辑** | 表单：名称、provider（下拉选择）、model、base_url（按 provider 自动填充默认值）、API Key、temperature、max_tokens |
| **测试** | 点击测试按钮，发送简单请求验证连通性，显示成功/失败/延迟 |
| **删除** | 确认对话框；如被 Agent 引用则提示无法删除并列出关联 Agent |

#### 22.6.2 MCP 管理页

| 功能区 | 说明 |
|--------|------|
| **列表** | 展示已注册的 MCP Server，显示名称、transport 类型、工具数量、最近测试状态 |
| **创建/编辑** | 表单：名称、transport 类型（下拉）、URI/command+args（按 transport 类型切换表单）、headers、env |
| **测试与发现** | 点击测试按钮，连接 Server 并发现工具，展示工具列表（名称 + 描述 + 参数 schema） |
| **工具调试** | 选择某工具 → 填参数 → 点击调试 → 查看返回结果 |
| **删除** | 确认对话框；如被 Agent 引用则提示无法删除 |

#### 22.6.3 Tools 管理页

| 功能区 | 说明 |
|--------|------|
| **列表** | 展示已创建的 API 工具，显示名称、方法、URL、最近测试状态 |
| **创建/编辑** | 表单：名称、描述、HTTP 方法、URL、请求头、请求体模板、参数 Schema（JSON 编辑器）、响应提取、认证配置、是否标记为数据源 |
| **测试** | 填写测试参数 → 发送请求 → 展示 HTTP 状态码、原始响应、提取后结果、耗时 |
| **删除** | 确认对话框；如被 Agent 引用则提示无法删除 |

#### 22.6.4 Agent 创建/编辑表单更新

| 现有 | 更新后 |
|------|--------|
| model 手动填写 provider/model/key | 下拉选择已配置 LLM（+ 高级选项：自定义配置） |
| tool_sources 手动填写 MCP URI | 下拉选择已注册 MCP Server → 勾选工具 |
| 仅支持 local + mcp 工具 | 新增 API 工具选择（从已创建 API 工具列表中勾选） |
| `guidance_prompt` 纯文本手填 | 保留手填，同时在编辑页右侧增加 Guidance Copilot 多轮对话栏 |

#### 22.6.5 Agent Guidance Copilot（编辑页）

**页面布局**：

```text
┌──────────────────────────────┬──────────────────────────────┐
│ 左侧：Agent 编辑表单          │ 右侧：Guidance Copilot       │
│ name / role / system prompt  │ Copilot 模型选择             │
│ guidance_prompt 文本框       │ 消息流 / 输入框 / 候选草稿   │
└──────────────────────────────┴──────────────────────────────┘
```

**交互原则**：

1. 右侧 Copilot 只服务 `guidance_prompt` 生成，不修改 Agent 其他字段
2. Copilot 模型独立选择，并明确标注“仅用于生成工作指导，不影响 Agent 运行模型”
3. 候选草稿以独立卡片展示，用户手动点击“应用到 Guidance Prompt”后才回填左侧表单
4. 候选草稿可多次覆盖更新，但左侧表单始终保留最终确认权
5. 会话不持久化；离开页面后重新进入即从空白会话开始

**后端接口**：

`POST /api/agents/guidance-copilot/stream`

请求体包含：

- `copilot_llm_config_id`：Copilot 专用模型配置
- `agent_context`：当前编辑中的 Agent 草稿（`name`、`role_description`、`system_prompt`、`guidance_prompt`）
- `messages`：当前临时聊天记录（`role` + `content`）
- `mode`：`chat` / `refine` / `summarize_to_draft`

SSE 事件包含：

- `assistant.delta`：Copilot 正在生成的文本片段
- `assistant.completed`：Copilot 当前轮回复已收口
- `draft.ready`：基于本轮上下文整理出的候选草稿与推荐追问
- `completed`：本轮完整收口结果，便于前端统一进入完成态

第一阶段直接使用流式协议，统一前后端交互面，不再保留并行的非流式接口。

### 22.7 数据库表汇总

| 表名 | 阶段 | 承担职责 |
|------|------|----------|
| `llm_configs` | **二期** | LLM 模型配置：provider、model、API Key（加密）、参数；供 Agent 引用 |
| `mcp_servers` | **二期** | MCP Server 注册信息：transport、地址、已发现工具快照；供 Agent 引用 |
| `api_tools` | **二期** | API 工具定义：HTTP 模板、参数 Schema、认证；运行时包装为 BaseTool |

### 22.8 YAML 配置扩展

管理实体支持 YAML import/export，与现有体系保持一致：

```yaml
version: "1"

llm_configs:
  - id: gpt4o_main
    name: GPT-4o 主力
    provider: openai
    model: gpt-4o
    temperature: 0.3
    max_tokens: 4096
    api_key_env: OPENAI_API_KEY

  - id: qwen_flash
    name: 千问 Flash
    provider: dashscope
    model: qwen3.5-flash
    temperature: 0.3
    api_key_env: DASHSCOPE_API_KEY

mcp_servers:
  - id: finance_mcp
    name: 财报 MCP
    transport_type: sse
    uri: http://localhost:3001/sse

api_tools:
  - id: stock_realtime
    name: get_realtime_quote
    description: 获取股票实时行情
    method: GET
    url: https://api.example.com/v1/stocks/{symbol}/quote
    params_schema:
      type: object
      properties:
        symbol:
          type: string
          description: 股票代码
      required: [symbol]
    is_data_source: true
    data_type: json

agents:
  - id: analyst
    name: 分析师
    model:
      llm_config_id: gpt4o_main         # 引用已配置 LLM
    tool_sources:
      - type: mcp
        mcp_server_id: finance_mcp       # 引用已注册 MCP Server
        tools: [get_annual_report]
      - type: api
        api_tool_id: stock_realtime      # 引用已创建 API 工具
      - type: local
        name: search_stock_info
```

### 22.9 安全考虑

| 风险 | 防护措施 |
|------|---------|
| API Key 泄露 | 数据库加密存储 + API 返回脱敏 + 不写入日志 |
| SSRF（API 工具请求内部服务） | URL 白名单/黑名单校验，禁止访问内网地址（`127.0.0.1`、`10.*`、`172.16-31.*`、`192.168.*`） |
| MCP Server 恶意返回 | 响应体大小限制（默认 1MB）+ 超时控制 |
| API 工具注入 | 参数值 URL 编码 + body 模板使用安全序列化 |
| 跨用户资源访问 | 遵循 owner_id 隔离机制，查询默认过滤 |
