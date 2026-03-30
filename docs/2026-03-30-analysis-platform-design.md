# Neo Stock Team 股票分析平台设计文档

**日期**: 2026-03-30

**状态**: 修订版 v2，基于 v1 讨论版补充可行性、设计完整性与逻辑一致性修订

**目标**: 将 `Neo Stock Team` 设计为一个面向股票市场分析的 Agent 协作平台。用户可以创建专业分析师 Agent，将多个 Agent 组织为 Department，再通过 Workflow 串联多个 Department 或 Agent，形成自己的研究流水线。

---

## 1. 设计目标

当前设计只追求一件事：

> 让用户像搭建研究团队一样，搭建自己的股票分析流水线。

当前版本不追求做成一个过度通用的 Agent 操作系统，也不追求让用户直接理解底层 graph、状态机和执行器。

当前目标聚焦以下 4 件事：

1. 用户可以创建专业分析师 Agent
2. 用户可以把多个 Agent 组织成 Department
3. 用户可以用 Department 或单个 Agent 组成 Workflow
4. 各 Department 的结果可以稳定流转给下游 Department 消费

---

## 2. 核心设计原则

### 2.1 用户模型简单

对用户只暴露：

- `Agent`
- `Department`
- `Workflow`

用户不需要直接面对：

- 节点
- 边
- 调度器
- 状态机
- 底层协议细节

### 2.2 Department 是协作单元，不是行政组织树

`Department` 表达的是：

- 哪些 Agent 一起工作
- 谁负责收口
- 这组人如何协作
- 最终对外交付什么

它不是企业 HR 组织，不需要承载复杂行政层级。

### 2.3 默认路径必须简单

如果用户只想让几个 Agent 或 Department 串行工作，也必须天然成立。

因此：

> 简单串行也是正式工作方式，不是降级路径。

### 2.4 Department 内部复杂，Department 对外简单

Department 内部可以有复杂协作，但对外必须有稳定交付。

也就是说：

- 内部复杂度封装在 Department 内部
- 下游默认消费 Department 对外发布的结果
- 不默认消费 Department 内部原始过程

### 2.5 Workflow 负责流转，不负责理解上游内部细节

Workflow 的职责是：

- 编排顺序
- 组织上游结果流转
- 保存完整状态

Workflow 不应该打穿上游 Department 的内部过程。

### 2.6 优先复用 LangGraph 已有能力

当前系统明确构建在 `LangGraph` 之上，因此对于框架已经提供的能力，
不再额外设计一套平行机制。

当前建议直接复用：

- `StateGraph` / DAG 编排
- graph state schema
- `checkpointer`
- `thread_id`
- `get_state_history`
- `interrupt()` / `Command(resume=...)`
- `stream` / `stream_events`

也就是说：

- 运行编排交给 `LangGraph`
- 状态持久化与恢复交给 `LangGraph`
- 历史回放与状态追溯优先使用 `LangGraph` 已有能力
- 人工审批或暂停恢复优先使用 `LangGraph` HITL 能力
- 运行事件流优先使用 `LangGraph` 的流式事件能力

### 2.7 所有 LLM 生成输出默认采用流式输出

当前版本增加一个全局前提：

> 设计中所有由 LLM 生成的输出，默认都采用流式输出。

这里包括：

- Department 内部成员 Agent 的执行输出
- manager 收口阶段的 LLM 输出
- `final_result` 整理输出
- 单人 Department 场景下的 Agent 输出

这意味着：

- 输出过程优先面向实时展示与渐进更新
- 可观测性需要能够看到流式生成过程中的关键阶段
- UI 不只展示最终文档，也应支持展示进行中的输出状态

当前版本不再把流式输出视为可选增强，而将其作为默认输出方式。

### 2.8 数据采集与分析分离（推荐实践）

当前版本推荐（但不强制）的数据流转模式：

> 原始数据的搜集与整理，建议独立于分析归纳过程。

这是推荐的最佳实践，不是系统强制约束。用户完全可以在同一个 Department 中同时做数据搜集和分析。

推荐分离的原因：

- 防止 LLM 在总结时丢失关键数据和细节
- 原始数据从一开始就独立存在，不会在分析过程中被压缩或消化掉
- 每个下游 Department 都能直接引用原始数据，保证分析有据可依

### 2.9 错误处理分层负责

> 错误分层处理，每层独立重试，不做无限重试循环。

具体策略见第 17 章。

---

## 3. 用户可见模型

### 3.1 Agent

`Agent` 是最小的专业分析单元，对应一个专业分析师。

它回答的是：

- 这个分析师是谁
- 擅长什么
- 能用什么工具
- 采用什么提示词
- 输出倾向是什么

典型示例：

- 基本面研究员
- 市场研究员
- 事件研究员
- 风险研究员
- 研究经理
- 数据搜集员（负责搜集原始数据，不做分析归纳）

### 3.2 Department

`Department` 是一组 Agent 的协作单元。

标准 Department 至少包括：

- 成员 Agent
- 一个 manager（单人 Department 除外，其 Agent 自身兼任 manager，走简化路径）
- 一个工作方式
- 一个目标
- 一个对外交付结果

建议的最小配置模型：

```yaml
departments:
  - id: research_dept
    name: 研究部门
    members:
      - fundamental_analyst
      - market_analyst
      - event_analyst
    manager: research_manager
    work_mode: board_collaboration
    objective: 形成研究结论
```

当前版本建议特别支持一种数据研究 Department：

```yaml
departments:
  - id: data_research_dept
    name: 数据研究部门
    members:
      - stock_data_collector
      - financial_data_collector
      - news_data_collector
    manager: data_organizer
    work_mode: sequential
    objective: 搜集并整理原始数据，不做分析归纳
    output_mode: structured_data    # 标记输出包含结构化数据附件
```

数据研究 Department 的特点是：

- 成员 Agent 只调用工具搜集数据、整理格式，不做分析归纳
- 输出以 `data_attachments` 形式传递，保持原始数据结构
- 下游分析 Department 的 prompt 模板中可显式引用 `data_attachments`

#### 3.2.1 数据预取 Agent

在数据研究 Department 之前，建议配置一个**数据预取 Agent** 作为 DAG 的首个 step：

```yaml
agents:
  - id: data_prefetch_agent
    name: 数据预取助手
    system_prompt: |
      你是数据预取助手。根据用户的研究标的，依次调用以下工具获取基础数据：
      1. get_market_overview — 大盘整体数据
      2. get_stock_history — 标的近 90 天历史数据
      3. get_realtime_quote — 标的当日行情
      4. get_stock_basic_info — 标的基本信息（公司概况、财务摘要）
      请逐一调用所有工具，确保全部获取。
    tools:
      - get_market_overview
      - get_stock_history
      - get_realtime_quote
      - get_stock_basic_info
```

设计要点：

- **预取 Agent 走单人 Department 简化路径**（直接输出 → `final_result` + `data_attachments`）
- **LLM 自动从 user_input 解析参数**（如"分析 000001" → `symbol="000001"`），无需硬编码参数传递
- **工具返回的结构化数据自动收集为 `data_attachments`**，通过 `latest_upstream_results` 自然流转给下游
- **prompt 极简**，一次 function calling 调用即可完成，token 消耗低
- **基础数据确定性高**：预取 Agent 确保必需数据一定获取到；数据研究 Department 的成员 Agent 可以根据分析需要自主调用工具补充额外数据

对应的 Workflow 配置：

```yaml
steps:
  - id: data_prefetch
    uses: data_prefetch_agent         # 单人 step，固定工具集，确保基础数据

  - id: data_research
    uses: data_research_dept          # 下游消费 data_prefetch 的 data_attachments
    depends_on: [data_prefetch]       # 成员 Agent 可额外补充数据

  - id: research
    uses: research_dept
    depends_on: [data_research]

  - id: debate
    uses: debate_dept
    depends_on: [research]

  - id: risk
    uses: risk_dept
    depends_on: [debate]
```

这样数据来源自然分为两层：
1. **预取层**（data_prefetch_agent）：确定性数据，系统确保获取，执行快
2. **补充层**（data_research_dept 成员）：灵活数据，Agent 自主决策，按需补充

### 3.3 Workflow

`Workflow` 表达的是：

- 哪些 Agent 或 Department 参与
- 前后顺序是什么
- 哪些步骤依赖哪些上游

建议默认按列表顺序执行，只有复杂分叉场景才显式声明依赖。

当前建议保留用户层灵活性：

- 用户可以直接在 Workflow 中引用 Department
- 也可以直接在 Workflow 中引用单个 Agent

但运行时统一采用：

> 单个 Agent 直挂 Workflow 时，自动包装成一个"单人 Department"再执行。

这样可以同时满足：

- 用户配置简单
- Department 仍然是统一执行边界
- 外层结果流转逻辑保持一致

#### 3.3.1 单人 Department 的简化执行路径

对于自动包装的单人 Department，当前建议采用简化执行路径：

> Agent 的直接输出即为 `final_result`，跳过 manager 收口阶段。

这样做的原因是：

- 单人场景下没有多个成员结果需要汇总，manager 收口没有意义
- 避免一个单 Agent 的工作被拆成多次无意义的 LLM 调用
- 用户感知的"直接用一个 Agent"不应在运行时变得异常重量级

也就是说，单人 Department 的执行链是：

```text
Agent 执行
  ↓
输出即为 final_result
  ↓
收集 Agent 工具调用中产出的 data_attachments（如果有）
  ↓
组装 DepartmentResultPackage
  ↓
写回 LangGraph graph state
```

其中 `data_attachments` 的收集方式与标准路径相同：
从 Agent 执行过程中工具调用返回的结构化数据中自动提取。

而不是走完完整的"成员执行 → manager 收口 → 结果整理"流程。

建议的最小 step 模型：

```yaml
steps:
  - id: data_prefetch
    uses: data_prefetch_agent

  - id: data_research
    uses: data_research_dept
    depends_on: [data_prefetch]

  - id: research
    uses: research_dept
    depends_on: [data_research]

  - id: debate
    uses: debate_dept
    depends_on: [research]

  - id: risk
    uses: risk_dept
    depends_on: [debate]
```

---

## 4. Department 工作方式

当前建议保留 5 种工作方式：

- `sequential`
- `board_collaboration`
- `roundtable`
- `debate`
- `sequential_review`

**第一阶段只实现 `sequential` + `debate`**，其他三种保留接口定义，不做实现。理由：

- `sequential` 最简单，用于验证主链流转
- `debate` 最有股票分析特色（多空对抗），用于验证复杂协作
- `board_collaboration` 和 `roundtable` 在 LLM Agent 场景下控制流差异很小（都是多个 Agent 依次生成内容），区别主要在 prompt 措辞，建议后续考虑合并为一种模式
- `sequential_review` 依赖 HITL 能力，适合在第二阶段 Department 内部迁移为 LangGraph 子图后再实现

它们的区别只体现在 Department 内部如何协作，不改变 Department 对外发布结果的基本方式。

当前建议先统一 Department 的外层主流程：

```text
接收输入
  ↓
按协作模式运行内部协作
  ↓
manager 收口
  ↓
生成 final_result
  ↓
写回 graph state
```

也就是说：

- 协作模式的差异主要发生在"内部协作"阶段
- manager 收口和结果发布尽量统一
- 不同模式主要通过中间协作流程来区分

### 4.1 sequential

运行流程：

```text
接收输入
  ↓
成员 A
  ↓
成员 B
  ↓
成员 C
  ↓
manager 收口
  ↓
生成 final_result
```

特点：

- 严格顺序执行
- 后一个成员读取前一个成员的结果继续推进
- 不强调显式讨论
- 最像线性流水线

#### 4.1.1 Sequential 模式的上下文注入策略

每个成员执行时，prompt 中注入的上下文包括：

1. **Department objective**（任务目标，所有成员共享）
2. **上游结果**（`latest_upstream_results` 中的 `final_result` + `data_attachments`，仅第一个成员注入）
3. **前序成员输出**：采用**累积注入**——成员 C 可以看到成员 A 和成员 B 的全部输出，而非只看成员 B

选择累积注入的原因：
- sequential 模式中每个成员分析角度不同（如基本面、技术面、宏观面），后续成员需要综合前序分析
- 如果只注入上一个成员的输出，则信息传递链可能丢失早期分析的细节
- 上下文过长时，通过 14.1 节描述的上下文压缩机制（langmem short_term）自动处理

> 上游结果只在第一个成员执行时注入 prompt。后续成员通过前序成员的输出间接获取上游信息，
> 避免重复注入导致 prompt 膨胀。

### 4.2 board_collaboration

运行流程：

```text
接收输入
  ↓
初始化共享板
  ↓
成员 A 补充
成员 B 补充
成员 C 补充
  ↓
必要时继续补充一轮
  ↓
manager 收口
  ↓
生成 final_result
```

特点：

- 成员围绕同一个共享工作板协作
- 重点是补证、修正、标注分歧
- manager 最终收口形成统一结论
- 适合研究部门、多视角补充证据场景

### 4.3 roundtable

运行流程：

```text
接收输入
  ↓
第 1 轮：各成员发言
  ↓
轮次小结
  ↓
第 2 轮：各成员继续回应
  ↓
轮次小结
  ↓
manager 总结
  ↓
生成 final_result
```

特点：

- 有明确轮次
- 每轮都基于上一轮结果继续讨论
- 更像正式会议讨论过程
- 适合复杂议题交换观点和形成会议结论

### 4.4 debate

运行流程：

```text
接收输入
  ↓
正方给观点
  ↓
反方给观点
  ↓
若干轮攻防
  ↓
judge 裁决
  ↓
manager 基于裁决生成 final_result
```

#### 4.4.1 judge 与 manager 的角色分离

当前版本明确：

> debate 模式下 judge 和 manager 是两个独立角色。

**judge** 是 Department 内部的协作参与者，负责评判辩论双方的论据质量和胜负，
给出裁决结论。judge 的输出是内部协作产物，不是对外交付文档。

**manager** 仍然负责收口和生成 `final_result`，但此时的"收口"不是重新评判，
而是基于 judge 裁决组织正式文档。

这样做的原因是：

- 裁判的职责是中立评判，关注论据质量
- manager 的职责是对外交付，关注文档可读性和完整性
- 强行由同一个角色完成两种截然不同的思维模式，容易导致裁决结论在整理阶段被无意修改

debate 模式的配置相应增加 `judge` 字段：

```yaml
departments:
  - id: debate_dept
    name: 辩论部门
    members:
      - bull_analyst
      - bear_analyst
    judge: debate_judge             # debate 模式专有字段
    manager: research_manager
    work_mode: debate
    debate_rounds: 3
    objective: 暴露多空分歧并裁决
```

特点：

- 至少存在两方对立立场
- 重点不是共同补充，而是冲突暴露与论证压测
- judge 负责裁决，manager 基于裁决生成正式文档
- 适合多空对抗、正反论证场景

### 4.5 sequential_review

运行流程：

```text
接收输入
  ↓
作者 / 产出者提交
  ↓
审阅者给意见
  ↓
必要时修订
  ↓
manager 审批
  ↓
生成 final_result
```

特点：

- 核心不是自由协作，而是逐级把关
- 审阅者重点关注问题、修改意见和是否通过
- manager 负责最终审批
- 适合风控、审稿、经理验收场景

如果后续需要引入人工审批节点，当前建议优先使用 `LangGraph` 的：

- `interrupt()`
- `Command(resume=...)`

而不是另做一套暂停/恢复机制。

### 4.6 工作模式扩展接口

当前建议所有工作模式实现统一的扩展接口，新增模式只需实现该接口并注册。

#### 4.6.1 接口设计思路

每个工作模式实现两个核心方法：

- `validate_config`：校验 Department 配置是否满足该模式要求（如 debate 需要至少 2 个成员和 judge 配置）
- `run_collaboration`：执行内部协作过程，返回协作结果交给外层统一的 manager 收口流程

具体参数签名在实现首个工作模式时确定，当前只约定接口职责和注册扩展方式。

#### 4.6.2 协作输出

协作完成后返回的结果至少包含：

- 各成员的输出内容
- 协作过程中的中间产物（看板内容、辩论日志等）
- judge 裁决结论（debate 模式专用）

#### 4.6.3 注册与扩展

```python
WORK_MODE_REGISTRY: dict[str, type[WorkMode]] = {
    "sequential": SequentialMode,
    "board_collaboration": BoardCollaborationMode,
    "roundtable": RoundtableMode,
    "debate": DebateMode,
    "sequential_review": SequentialReviewMode,
}
```

新增模式只需要：

1. 实现 `WorkMode` 接口的两个方法
2. 注册到 `WORK_MODE_REGISTRY`
3. 外层的 manager 收口 → `final_result` 生成完全不用动

### 4.7 Department 内部实现的阶段策略

当前建议明确采用两阶段实现策略：

**第一阶段**：Department 内部用纯 Python 编排。

- 流式输出通过 LLM `stream()` 方法实现，不依赖 `stream_events`
- HITL 能力在第一阶段只支持 Workflow step 级别，不支持 Department 内部粒度
- checkpointer 不覆盖 Department 内部状态

**第二阶段**：将 Department 内部迁移为 LangGraph 子图。

- 获得原生 checkpoint、HITL 和 `stream_events` 能力
- Department 内部每个协作步骤都可以作为子图节点被追踪
- interrupt() 可以用于 Department 内部的审阅、修订等场景

当前版本先实现第一阶段，第二阶段在外层 Workflow 流转稳定后推进。

第二阶段推荐触发条件（满足任一即可启动）：

- 第一阶段已有至少 2 条 Workflow 在生产环境稳定运行
- 出现了 Department 内部粒度的 HITL 需求（如 `sequential_review` 中的人工审阅）
- Department 内部需要 checkpoint 恢复能力（如长耗时协作中途失败）

---

## 5. Department 的内部产物与对外产物

当前建议明确分成两层。

### 5.1 内部原始产物

Department 内部协作会自然产生很多原始内容，例如：

- 成员分析稿
- 共享看板
- 辩论日志
- 审阅意见
- 中间摘要
- judge 裁决（debate 模式）

这些内容用于：

- Department 内部协作
- 内部追溯（通过数据库查询）

它们默认不作为跨 Department 的主流转输入。

### 5.2 对外发布产物

Department 在内部协作完成后，要对外发布整理后的结果。

这些才是：

- 写回 `LangGraph` graph state
- 供下游 Department 消费
- 在 Workflow 中流转的正式交付物

---

## 6. Department 的结果包模型

当前建议 Department 对外发布采用单文档 + 可选数据附件模型：

### 6.1 final_result

`final_result` 表示：

> Department 的正式结果文档，同时也是下游 Department 的默认消费对象。

它的职责是：

- 表达该 Department 的正式结论
- 作为留档和正式依据
- 独立成立，不依赖其他补充说明
- 面向下游 Department 的主流转文档

示例：

- 研究部门的正式研究报告
- 辩论部门的正式裁决文档
- 风控部门的正式审批文档
- 数据研究部门的数据整理报告

### 6.2 data_attachments

`data_attachments` 表示：

> Department 输出中附带的结构化数据附件（可选）。

它的职责是：

- 保持原始数据的结构化传递，避免被 LLM 在总结时压缩或丢失
- 供下游 Department 的 prompt 直接引用
- 不替代 `final_result`，而是作为补充数据源

```python
class DataAttachment(TypedDict):
    id: str                         # 附件唯一 ID
    type: Literal["table", "text", "list", "json"]
    title: str                      # 附件标题
    content: str                    # 附件内容

class DepartmentResultPackage(TypedDict):
    department_id: str
    step_id: str
    final_result: str                              # 正式结果文档（必有）
    data_attachments: list[DataAttachment] | None   # 结构化数据附件（可选）
    completed_at: str
```

### 6.3 data_attachments 大小限制

由于 `data_attachments` 会被注入下游 Agent 的 prompt，需要防止超过 LLM 上下文限制。

当前建议：

- 单个 `DataAttachment` 的 `content` 字段上限为 **4000 tokens**
- 单个 `DepartmentResultPackage` 中所有 `data_attachments` 合计上限为 **16000 tokens**
- 超过上限时，系统自动截断并在末尾附加 `[数据已截断，完整数据可通过 result_docs 表查询]`
- 具体 token 上限可配置，在 Workflow 运行配置中指定

### 6.4 为什么采用单文档而不是双文档

原始设计中有 `final_result` + `published_outputs` 双文档模型。
当前版本改为单文档 + 数据附件，原因如下：

1. **避免冗余 LLM 调用**：双文档需要 2 次独立 LLM 整理，在 3~5 个 Department 的 Workflow 中额外增加 6~10 次 LLM 调用
2. **消除内容重叠**：大多数场景下 `final_result` 和 `published_outputs` 内容高度相似，两次 LLM 调用产出近乎相同的文档
3. **数据传递问题用数据附件解决**：原本希望 `published_outputs` 携带更多原始数据给下游，现在通过 `data_attachments` 独立传递结构化数据，更精确且不依赖 LLM 整理
4. **简化流式输出体验**：只需一次文档生成的流式输出，不存在"等待第二份文档"的串行瓶颈

---

## 7. Department 的 LLM 整理动作

当前建议 Department 对外发布通过一次 LLM 整理动作完成。

当前版本明确：

> 这次整理动作的输出，默认采用流式输出。

### 7.1 结果整理

目标：

> 生成 `final_result`

输入：

- Department 内部协作产生的结果
- manager 的收口判断
- judge 裁决（debate 模式，如果有）

输出：

- Department 的正式结果文档 `final_result`

这一阶段只负责：

- 收口
- 定结论
- 形成正式文档
- 确保关键数据引用完整

### 7.2 数据附件的生成

`data_attachments` 不由 LLM 整理生成，而是通过工具调用的返回值自动收集。

具体收集方式：

1. Agent 在执行过程中调用工具（如数据查询工具），工具返回结构化数据
2. 系统在 Agent 执行完毕后，从工具调用记录中提取标记为结构化数据的返回值
3. 这些数据被自动组装为 `DataAttachment` 列表

> **工具标记协议**：具体如何标记工具返回值为结构化数据（如通过工具注册时声明），在实现阶段确定。

也就是说，收集 `data_attachments` 的责任在系统侧（Department 执行框架），而非 LLM 或 Agent 自身。Agent 只需要正常调用工具，系统负责从工具返回中提取数据附件。

这样做的好处是原始数据不经过 LLM "加工"，保持数据准确性。

---

## 8. Department 发布整理动作由谁负责

当前建议默认由 `manager` 负责触发和完成。

原因很简单：

- manager 本来就负责收口
- `final_result` 生成本质上是收口后的对外交付动作
- 这比单独引入新的 publisher 角色更简单

因此当前建议理解为：

```text
Department 内部协作
  ↓
manager 收口
  ↓
结果整理 prompt
  ↓
生成 final_result
```

对于 debate 模式，流程调整为：

```text
Department 内部辩论
  ↓
judge 裁决
  ↓
manager 基于裁决收口
  ↓
结果整理 prompt
  ↓
生成 final_result
```

后续如果确有需要，再考虑独立发布角色，但不是当前版本重点。

---

## 9. Workflow 的外层编排方式

当前建议：

> Workflow 外层使用 `LangGraph` 按 DAG 编排 step；在用户配置层，step 可以引用 Agent 或 Department。

这意味着：

- 每个 Workflow step 在用户配置层可以引用单个 Agent 或一个 Department
- 但运行图中的执行节点统一视为 Department 节点
- 边表示 step 之间的依赖关系

当前建议强调：

- 线性流程只是 DAG 的特例
- 多上游汇聚到一个下游 Department 时，天然适合用 DAG 表达

典型结构可以是：

```text
[数据研究部门] ──┐
                ├──> [基本面分析部门] ──┐
[数据研究部门] ──┤                     ├──> [辩论部门] ──> [风控部门]
                ├──> [市场分析部门] ──┘
                └──> [事件分析部门] ──┘
```

或者更简单的链式：

```text
[数据研究部门] -> [研究部门] -> [辩论部门] -> [风控部门] -> [报告部门]
```

### 9.1 Workflow 的职责

当前建议外层 Workflow 只负责：

1. 选择当前 step
2. 根据 topology 中的依赖关系，从 `upstream_results` 中提取当前 step 可见的上游结果包集合（即 `latest_upstream_results`）
3. 调用当前 step 的执行单元
4. 接收当前 step 的结果包
5. 更新 `LangGraph` graph state
6. 推进到下一步

Workflow 不负责：

- Department 内部协作
- Department 内部结果整理
- 结果整理 prompt 细节
- 业务分析内容本身

### 9.2 Agent step 与 Department step 的统一方式

当前建议：

> 在 Workflow 眼里，所有 step 最终都应统一成 Department 级执行单元。

当前建议采用：

- 如果 step 本身引用的是 Department，就直接执行该 Department
- 如果 step 本身引用的是单个 Agent，就在运行时自动包装成"单人 Department"并走简化执行路径（见 3.3.1 节）

这样统一后：

- 执行前都以当前 graph state 作为输入来源
- 执行后都交回 Department 结果包
- Workflow 外层不需要分两套回写逻辑

当前建议：

> Workflow 统一的是 Department 级输入输出接口，不再区分 Agent step 和 Department step 的流转形态。

### 9.3 Department 内部与 Workflow 外层的关系

当前建议明确采用：

- 外层 Workflow 用 `LangGraph DAG` 串联 step
- Workflow step 在运行时统一映射为 Department 执行节点
- Department 内部协作模式第一阶段作为 Department 内部 Python 流程实现（见 4.7 节）

也就是说：

```text
Workflow DAG
  ↓
Department 执行节点
  ↓
Department 内部按 work_mode 执行
```

其中：

- 原生 Department step 直接映射为 Department 执行节点
- 单个 Agent step 自动包装后，也映射为 Department 执行节点

当前优先级仍然是：

> 先把外层 Workflow 的 step 编排和结果流转跑通。

### 9.4 DAG 并行执行设计

当 DAG 中存在并行分支时（如研究部门和市场部门并行 → 辩论部门），
需要明确以下设计：

#### A. State 合并策略

并行分支完成后各自写入自己的 `step_id → result_package`。
`upstream_results` 字段需要使用 LangGraph 的 `Annotated[..., merge_fn]` reducer：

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
```

`step_runtime` 同样使用 reducer 按 `step_id` 合并，后写覆盖。

#### B. 并行调度方式

利用 LangGraph 的条件边和 `Send()` 实现：

1. `prepare_step` 节点根据 topology 判断哪些 step 的所有上游都已完成
2. 如果有多个 step 满足条件，使用 LangGraph `Send()` 并行派发
3. 各 step 独立执行，通过 reducer 合并结果
4. 合并完成后回到 `prepare_step` 检查是否有新的可执行 step

> **实现备注**：LangGraph 原生支持在 `StateGraph` 中声明多个条件边指向不同节点实现静态并行。
> `Send()` 更适合运行时动态确定并行数量的场景。
> 由于 Workflow 的 DAG 结构在运行前已确定（来自 topology 配置），
> 优先验证原生条件边并行方式是否已满足需求，`Send()` 作为备选方案。

#### C. 并行失败处理

并行分支之一失败时：

1. 失败的分支标记 `step_runtime[step_id].status = "failed"`
2. 其他并行分支继续执行不受影响
3. 汇聚到下游 step 时，下游检查所有上游的 status
4. 如果有上游 failed：
   - 该上游配置了 `on_failure: skip_and_continue` → 下游继续，`latest_upstream_results` 中该上游对应的结果包为失败占位包：
     ```python
     DepartmentResultPackage(
         department_id=failed_dept_id,
         step_id=failed_step_id,
         final_result="[上游 step 执行失败，相关数据缺失，请基于现有信息工作]",
         data_attachments=None,
         completed_at=failure_time,
     )
     ```
   - 该上游配置了 `on_failure: fail_workflow` → 终止 Workflow

#### D. 并行流式输出隔离

并行 Department 同时流式输出时：

- 每个 WebSocket event 携带 `department_id` 和 `step_id`
- UI 端按 `department_id` 分栏/分 tab 展示
- 用户可以自由切换查看哪个部门的实时输出

#### E. `latest_upstream_results` 的上下文注入

当前建议明确：

> `latest_upstream_results` 不是 LangGraph 自动提供的可见性过滤，
> 而是由 Workflow 调度层在每个 step 执行前主动计算的上下文注入。

LangGraph 的 `StateGraph` 中所有节点共享同一份 state，不存在"节点只看到自己上游 state 子集"的机制。因此 `latest_upstream_results` 需要在每个 step 执行前，由 Workflow 调度层根据 topology 依赖关系从 `upstream_results` 中提取可见子集：

**提取规则**：
1. 根据 `topology.dependencies[current_step_id]` 确定直接上游 step 列表
2. 从 `upstream_results` 中取每个上游 step 的最新结果包（`[-1]`）
3. 组装为 `dict[str, DepartmentResultPackage]`，作为 Department 的输入

> **并行安全说明**：`latest_upstream_results` 由调度层计算后作为局部变量传入 Department，
> 不写入 graph state，在并行分支中不存在竞态。

这不是可见性控制机制，而是上下文注入选择器。state 本身仍然全局可见，但每个 step 的 prompt 只注入计算出的上游结果内容（包含 `final_result` + `data_attachments`）。

#### F. 第一个 step 的输入来源

当没有上游依赖时（即 `topology["dependencies"][step_id]` 为空列表），
`latest_upstream_results` 为空，此时 step 的输入来源是：

> `state["run"]["user_input"]`

调度层在检测到无上游依赖时，应将 `user_input` 作为输入注入到 Department 的执行上下文中。

`user_input` 由 Workflow 启动 API 的调用方传入，写入 `RunInfo` 后不可变：

```python
# Workflow 启动入口（伪代码）
def start_workflow(workflow_id: str, user_input: str) -> str:
    """启动 Workflow 运行，返回 run_id"""
    run_info = RunInfo(
        workflow_id=workflow_id,
        status="running",
        user_input=user_input,
        config_snapshot_hash=snapshot_config(workflow_id),
    )
    thread_id = f"{workflow_id}_{generate_run_id()}"
    graph.invoke({"run": run_info, "topology": load_topology(workflow_id)},
                 config={"configurable": {"thread_id": thread_id}})
    return thread_id
```

#### G. Workflow 最终输出

当前版本明确：

> Workflow 的最终输出就是 DAG 中最后一个完成的 step 的结果包（`DepartmentResultPackage`）。

如果 DAG 有多个终端节点（无下游的 step），则 Workflow 最终输出为所有终端节点的结果包集合。

> **多终端节点处理**：当存在多个终端节点时（例如并行分支各自输出），系统按 step_id 字典序排列所有终端结果包，
> 将第一个终端节点的 `final_result` 作为 Workflow 的主输出呈现，其余作为补充附件。
> 如果用户希望所有终端结果合并为一份文档，应在 DAG 末尾配置一个汇聚的"报告 Department"。

> **配置校验建议**：Workflow 配置保存时，如果 DAG 存在多个终端节点且未显式配置汇聚 step，
> 系统应给出警告提示（不阻断），引导用户确认是否需要添加汇总 Department。

Workflow 不额外做一次汇总 LLM 调用。如果用户需要跨 Department 的总结报告，应在 Workflow 末尾显式配置一个"报告 Department"来完成。

---

## 10. WorkflowState 的整体定位

当前文档里的 `WorkflowState`，就是 `LangGraph` graph 的 state schema（TypedDict）。

也就是说：

- 这里不是在 `LangGraph` 外面再设计一套新的状态机制
- 这里只是在定义 graph state 中需要承载哪些业务字段
- step 执行前读取这份 graph state
- step 执行后更新这份 graph state

当前建议这份 graph state 主要承载两类信息：

1. 整个 Workflow 的运行信息
2. 跨 Department 流转所需的结果包信息

这里补充两条：

- graph state 的持久化由 `LangGraph checkpointer` 负责
- 每次 Workflow 运行应绑定 `thread_id`，用于恢复、继续执行与查看历史
- 每次 Workflow 运行启动时，快照当时的完整配置（Agent + Department + Workflow）并绑定到运行记录

---

## 11. LangGraph graph state 中的关键业务字段

当前版本给出 `WorkflowState` 的具体类型定义：

```python
class RunInfo(TypedDict):
    workflow_id: str
    status: Literal["pending", "running", "completed", "failed"]
    # ↑ 派生字段：从 step_runtime 状态集合推导，更新 step_runtime 时自动更新
    user_input: str
    config_snapshot_hash: str       # 指向运行时配置快照

class TopologyInfo(TypedDict):
    steps: list[str]                              # step ID 列表
    dependencies: dict[str, list[str]]            # step_id → 上游 step_id 列表

class StepRuntimeInfo(TypedDict):
    step_id: str
    department_id: str
    status: Literal["pending", "running", "completed", "failed", "skipped"]
    started_at: str | None
    ended_at: str | None

class DataAttachment(TypedDict):
    id: str
    type: Literal["table", "text", "list", "json"]
    title: str
    content: str

class DepartmentResultPackage(TypedDict):
    department_id: str
    step_id: str
    final_result: str
    data_attachments: list[DataAttachment] | None
    completed_at: str

class WorkflowState(TypedDict, total=False):
    # === Workflow 运行信息 ===
    run: RunInfo
    topology: TopologyInfo

    # === 上游结果流转 ===
    # 注意：latest_upstream_results 不在 graph state 中，
    # 由调度层计算后作为局部变量传入 Department。
    # 见 9.4E 节并行安全说明。

    upstream_results: Annotated[
        dict[str, list[DepartmentResultPackage]],
        merge_upstream_results,
    ]
    # step_id → 历史结果包列表（使用 reducer 合并并行分支）

    # === 运行记录 ===
    step_runtime: Annotated[
        dict[str, StepRuntimeInfo],
        merge_step_runtime,
    ]
    # step_id → 运行状态（使用 reducer 合并并行分支）
```

当前建议重点说明：

- `latest_upstream_results` **不存在于 graph state 中**，它由调度层根据 topology 计算得出（局部变量），见 9.4E 节
- `upstream_results` 和 `step_runtime` 使用 reducer 支持并行分支合并
- **`department_runs` 从 graph state 中移除**，Department 内部运行状态只写入数据库的 `step_runs` 表，不污染 graph state。这样 graph state 只承载流转必要的信息，Department 内部细节通过可观测性系统事后查询
- **`artifacts` 从 graph state 中移除**，Department 内部中间产物（看板内容、辩论日志等）只写入数据库，不膨胀 graph state

### 11.1 run

保存整次运行的全局信息，例如：

- 当前 workflow
- 当前状态
- 用户输入
- 运行时配置快照 hash

但"这次运行是谁"以及"如何恢复到这次运行"，优先依赖：

- `thread_id`
- `checkpointer`

不再额外设计一套独立运行恢复机制。

### 11.2 topology

保存当前 workflow 的步骤与依赖关系。

由调度层在 Workflow 启动时根据用户配置的 steps 和 dependencies 初始化。

### 11.3 latest_upstream_results（已从 graph state 移除）

> `latest_upstream_results` 不再是 graph state 的字段。

它由调度层在每个 step 执行前根据 `topology.dependencies` 从 `upstream_results` 中计算得出（见 9.4E 节），作为 Department 的输入传入。

这样做的原因：
- 避免在并行分支中对 graph state 产生竞态覆写
- graph state 只保留流转必要的累积数据（`upstream_results`），不保留临时计算值

下游 Department 的消费入口是这个局部变量，不是 graph state 的字段。

### 11.4 upstream_results

表示：

> 当前 workflow 中完整的上游结果包历史池。

这里保存：

- 每个 step 的结果包列表（list 结构，追加写入）
- 常规场景下每个 step 只有一个结果包
- `retry_department` 重试场景下会追加新版本的结果包

调度层始终取 `[-1]`（最新版本）作为 `latest_upstream_results`。

它不是默认输入，而是历史追溯来源。

如果后续需要查看状态历史、恢复到某个历史检查点、或回放执行过程，
优先使用 `LangGraph` 的：

- `get_state_history`
- `update_state`
- checkpoint 恢复

不额外设计新的历史回放系统。

### 11.5 step_runtime

保存每个 step 的运行状态，只记录：

- step 当前状态
- 关联的 department_id
- 开始和结束时间

它是 graph state 中的 step 级运行状态，不包含 Department 内部细节。

---

## 12. 上游结果的流转规则

当前建议正式采用以下规则。

### 12.1 Department 结果包

当前建议每个 Department 的一次执行，对外统一产出一个结果包。

这个结果包固定包含：

- `final_result`（必有）
- `data_attachments`（可选）

其中：

- `final_result` 是 Department 的正式结果文档，同时也是下游默认消费对象
- `data_attachments` 是结构化数据附件，用于独立传递原始数据给下游

当前建议强调：

> 这些内容不应在 `WorkflowState` 中分散存放，而应作为同一次 Department 执行的一个统一结果包绑定保存。

### 12.2 latest_upstream_results（局部变量，非 graph state 字段）

当前建议：

> `latest_upstream_results` 保存当前 step 要消费的上游最新结果包集合。

如果某一步有多个上游，就在这里同时保存多个上游的最新结果包。

这里的范围由 Workflow 调度层在 step 执行前根据 `topology.dependencies` 计算（见 9.4E 节），作为 Department 的输入传入。

### 12.3 upstream_results

当前建议：

> `upstream_results` 保存完整的历史结果包池。

也就是说，它保存的是历史上游各 Department 多次执行形成的结果包集合，而不是散落的单份文档。

这样系统既有：

- 当前默认消费集
- 又保留完整历史追溯能力

### 12.4 主流转与正式留档

当前建议：

- 下游默认消费结果包中的 `final_result`
- 如果结果包包含 `data_attachments`，下游 prompt 中也应注入这些数据附件
- 正式留档同样依赖 `final_result`

---

## 13. 下游 Department 如何消费上游结果

当前建议把规则收得很简单。

### 13.1 默认消费

下游 Department 默认消费 `latest_upstream_results`（当前 step 可见的上游最新结果包集合）。

这是默认输入。

在默认消费路径中，下游读取每个结果包里的：

- `final_result`
- `data_attachments`（如果有）

### 13.2 原则

当前版本的消费模型极简：

> 下游 Agent 只通过 `latest_upstream_results` 消费上游输出。
> 每个结果包包含 `final_result`（分析结论）+ `data_attachments`（原始数据）。
> 不提供额外的补读工具。

如果后续版本确有需要读取非直接上游的历史数据，再按需引入补读能力。当前版本聚焦主流转路径。

---

## 14. 读取与上下文整理的轻量约定

当前版本只使用轻量辅助函数完成上下文整理，不引入独立的上下文框架层。

> Department 节点在执行时，直接基于 `LangGraph` graph state 读取当前可见内容，
> 再用很轻的辅助函数把这些内容整理成当前 actor 的执行输入。

> Workflow 不额外做一层重输入拼装，而是把当前 graph state 交给节点；
> 节点内部再完成轻量输入整理。

当前只保留一个最小约定：

> 默认读取 `latest_upstream_results`（包含 `final_result` + `data_attachments`）

然后按当前 actor 身份，把输入整理成执行所需材料，例如：

- 当前任务目标
- 当前上游分析结论（`final_result`）
- 当前上游原始数据（`data_attachments`）
- 当前 Department 共享上下文
- 当前 actor 私有上下文

这一步只是节点执行前的输入整理，不应继续扩展成新的中间框架层。

### 14.1 Agent 迭代过程中的上下文压缩

在 Department 内部协作中，Agent 的消息上下文可能因为以下原因不断膨胀：

- 多轮协作（如 roundtable 多轮发言、debate 多轮攻防）
- 工具调用返回大量结构化数据
- 多个成员的历史输出被注入当前 Agent 的上下文

当累积的消息 token 数接近模型上下文窗口时，需要自动压缩。

#### 触发条件

> 当 Agent 单次 LLM 调用的输入消息 token 数超过配置阈值时，自动触发上下文压缩。

具体阈值建议：

- `max_tokens_before_summary`：触发压缩的阈值（建议为模型上下文窗口的 70%）
- `max_tokens`：压缩后保留的最大 token 数（建议为模型上下文窗口的 50%）
- `max_summary_tokens`：摘要本身的最大 token 数（建议 512）

#### 压缩策略

采用 **滚动摘要**（Running Summary）策略：

1. 将超出阈值的旧消息用 LLM 压缩为一条摘要消息
2. 保留最近的消息不动
3. 后续如果再次超出阈值，基于已有摘要增量更新，不重复处理历史消息

压缩后的消息序列结构为：

```text
[system_message] + [summary_message] + [recent_messages]
```

#### 推荐实现方式

优先使用 `langmem` 的 Short Term Memory 能力：

- **函数式调用**：`langmem.short_term.summarize_messages()` — 适合第一阶段 Department 内部纯 Python 编排，在每次 LLM 调用前检查并压缩
- **图节点方式**：`langmem.short_term.SummarizationNode` — 适合第二阶段 Department 内部迁移为 LangGraph 子图后，作为 LLM 调用前的固定节点

第一阶段的典型用法：

```python
from langmem.short_term import summarize_messages, RunningSummary

def invoke_agent_with_compression(
    messages: list,
    running_summary: RunningSummary | None,
    model,
    max_tokens: int,
) -> tuple[AIMessage, RunningSummary | None]:
    """在 Agent LLM 调用前自动压缩上下文"""
    result = summarize_messages(
        messages,
        running_summary=running_summary,
        model=model.bind(max_tokens=512),  # 摘要模型限制输出长度
        max_tokens=max_tokens,
        max_tokens_before_summary=int(max_tokens * 1.4),
        max_summary_tokens=512,
    )
    response = model.invoke(result.messages)
    return response, result.running_summary
```

#### 压缩的适用范围

| 场景 | 是否启用压缩 | 说明 |
|------|-------------|------|
| Department 内部多轮协作 | 是 | 轮次累积可能超窗口 |
| Agent 内部多轮工具调用（ReAct） | 是 | 工具返回数据可能很大 |
| manager 收口 | 视情况 | 如果成员输出很多，收口 prompt 也可能超窗口 |
| 单人 Department 单次执行 | 否 | 只有一次 LLM 调用，不存在累积 |

#### data_attachments 与压缩的交互

`data_attachments` 不参与消息压缩流程。它们在 prompt 注入时作为独立的结构化数据块，不混入消息历史。这意味着：

- 压缩只处理消息序列（`messages`），不处理 `data_attachments`
- `data_attachments` 的大小由 6.3 节的 token 上限独立控制
- Agent 的实际可用上下文 = 模型上下文窗口 - `data_attachments` token 数 - 系统提示 token 数

因此 `max_tokens_before_summary` 的配置需要考虑 `data_attachments` 的预留空间。

#### 阶段实现

- **第一阶段**：在 Department 内部的 Python 编排中，使用 `summarize_messages()` 函数，`RunningSummary` 作为 Department 内部的局部状态维护
- **第二阶段**：迁移为 `SummarizationNode`，`RunningSummary` 存入 LangGraph 子图 state 的 `context` 字段，获得 checkpoint 恢复能力

### 14.2 langmem 能力规划

当前系统选择 `langmem` 作为 Agent 记忆能力的基础库。`langmem` 提供四类记忆能力，
本节规划各能力在 Neo Stock Team 中的适用场景和引入阶段。

#### 能力总览

| langmem 能力 | 说明 | 系统中的场景 | 引入阶段 |
|:---|:---|:---|:---|
| Short Term Memory | 消息超窗口时自动摘要压缩 | Department 多轮协作、Agent 多轮工具调用 | **第一阶段（已采纳，见 14.1）** |
| Semantic Memory (Collection) | 按条目存储/检索事实知识，支持语义搜索 | Agent 跨 Workflow 复用分析知识 | **第二阶段** |
| Episodic Memory | 保存成功交互作为 few-shot 示例 | 辩论攻防模式积累、有效分析路径复用 | **第三阶段** |
| Procedural Memory (Prompt Optimization) | 基于反馈自动优化 Agent 的 system prompt | Agent prompt 持续优化 | **远期（依赖反馈闭环）** |

#### 第二阶段：Semantic Memory Collection

最直接的场景是 Agent 跨 Workflow 复用分析知识。

```text
首次分析贵州茅台：
  → 基本面研究员发现 "Q3 营收同比增长 15%，毛利率 92%"
  → Workflow 完成后，后台异步提取关键发现为 semantic memory
  → 存入 LangGraph Store，namespace=("agent_knowledge", "{agent_id}")

再次分析贵州茅台：
  → 研究员执行前搜索历史知识
  → 找到上次分析的关键发现，作为已知背景注入 prompt
  → 聚焦增量变化，避免重复搜集已知数据
```

实现方式建议：

- 提取时机：Workflow 完成后异步提取（Background Memory Formation），不影响运行时延迟
- 存储：使用 `LangGraph Store`（`AsyncPostgresStore`），与 LangGraph 原生集成
- 检索：Agent 执行前通过 `create_search_memory_tool` 或直接调用 `store.search()` 查询相关记忆
- 命名空间：`("agent_knowledge", "{agent_id}")` — 按 Agent 隔离知识

#### 第三阶段：Episodic Memory

场景：把成功的分析 Workflow 浓缩为 few-shot 示例。

```text
辩论部门执行 50 次后：
  → 自动提取"最有效的正反方论证结构"
  → 作为 episodic memory 注入后续辩论的 prompt
  → 辩论质量随运行次数提升
```

前提条件：

- 系统已有足够的历史运行数据（建议至少 30 次以上的 Workflow 运行）
- 已建立"分析质量"的评估标准（用户评分、结论准确率等）

#### 明确不引入的能力

- **Semantic Memory Profile**：用户偏好（投资风格、行业偏好、风险偏好）直接用 Agent/Workflow 配置字段表达更直接，不需要引入额外记忆机制
- **Procedural Memory (Prompt Optimization)**：自动优化 prompt 依赖明确的"好/坏"反馈信号，当前系统没有这个反馈闭环，远期再考虑

---

## 15. 当前推荐的整体执行链

当前建议把整条运行链收成下面这个版本：

```text
用户配置 Agent / Department / Workflow
  ↓
Workflow 启动，快照运行时配置
  ↓
Workflow 按 DAG 依赖执行 step
  ↓
prepare_step: 根据 topology 提取 latest_upstream_results
  ↓
如果 step 是 Agent，则走单人 Department 简化路径
如果 step 是 Department，则走标准路径
  ↓
[标准路径]
Department 内部协作（按 work_mode 接口执行）
  ↓
manager 收口（debate 模式先 judge 裁决）
  ↓
生成 final_result（流式输出）
  ↓
收集 data_attachments（如果有）
  ↓
[简化路径]
Agent 执行（流式输出）
  ↓
输出即为 final_result
  ↓
[统一]
组装 DepartmentResultPackage
  ↓
写回 LangGraph graph state
  ├── upstream_results[step_id].append(result_package)
  └── step_runtime[step_id].status = "completed"
  ↓
下游 Department 消费 latest_upstream_results（final_result + data_attachments）
```

如果需要在运行过程中暴露进度、节点事件或中间状态变化，
当前建议通过两条管道实现：

1. **实时管道**：通过 WebSocket 推送执行事件给 UI
2. **持久化管道**：写入数据库供事后查阅

必要时再接入 `LangSmith` 做更完整的 trace 观测。

---

## 16. 可观测性设计

> **阶段说明**：本章内容较重，在主链（Workflow 流转 + Department 执行）跑通之前，
> 只需实现最小集合（见 16.11 节）。WebSocket 事件协议、`observability_events` 表、
> `agent_runs` 表等可在第二阶段补充。避免在主链未稳定时投入过多可观测性建设。

当前系统的可观测性目标，不是单纯增加日志数量，而是要能看清：

1. Workflow 是怎么流转的
2. Department 是怎么协作的
3. Agent 在协作里做了什么
4. 上下文是怎么构建出来的
5. 工具是怎么被调用的
6. 最终产出了哪些文档

当前建议遵循最小入侵原则：

> 可观测性优先复用 `LangGraph` / `LangSmith` 已有能力，
> 业务侧只补充结构化事件与结果留档，不改主执行链。

### 16.1 两条并行观测管道

当前建议将可观测性分成两条管道：

#### 管道 A：实时运行状态（面向 UI 实时展示）

通过 WebSocket 推送，用户在网页上实时看到执行进度。

```yaml
websocket_events:
  # Workflow 级
  - type: workflow.step_changed
    payload: { step_id, status, department_name }

  # Department 级
  - type: department.phase_changed
    payload: { department_id, phase, active_agent_id }
    # phase: collaboration | manager_finalize | result_generation

  # Agent 级
  - type: agent.started
    payload: { agent_id, agent_name, role, department_id }

  - type: agent.tool_called
    payload: { agent_id, tool_name, args_summary }

  - type: agent.streaming_delta
    payload: { agent_id, delta_text }

  - type: agent.completed
    payload: { agent_id, output_preview }

  # 文档级
  - type: doc.generating
    payload: { doc_type, department_id, streaming: true }

  - type: doc.completed
    payload: { doc_type, department_id, doc_id }
```

#### 管道 B：持久化观测记录（面向事后查阅和审计）

写入数据库，用户可以事后回看完整执行过程。

### 16.2 三层可观测性分层

当前建议将持久化可观测性分成三层：

#### A. 框架层可观测性

直接依赖：

- `LangGraph`
- `LangSmith`

负责观察：

- 节点开始与结束
- DAG 执行顺序
- graph state 演化
- thread 级运行历史
- LLM / tool 调用 trace
- 中断、恢复、重试

这一层不再额外设计新的 trace、checkpoint、恢复或运行历史系统。

#### B. 业务层可观测性

这层是当前系统需要补的部分，负责记录：

- Workflow 关键阶段
- Department 协作关键阶段
- Agent 执行关键阶段
- 上下文构建关键信息
- 工具调用关键信息

这层采用结构化事件记录，不使用散乱文本日志。

#### C. 结果层可观测性

这层直接复用当前已经设计好的结果文档：

- `final_result`
- `data_attachments`

它们本身就是最重要的结果留档对象，不额外再造一套结果日志系统。

同时，由于当前系统默认采用流式输出，
结果层可观测性也应支持观察文档从生成中到生成完成的状态变化。

### 16.3 重点观测对象

当前建议优先观测以下对象：

- `WorkflowRun` 用来观察整条研究流水线当前走到哪里
- `StepRun` 用来观察一个 Department 当前处于什么协作阶段
- `AgentRun` 用来观察单个 Agent 在协作中的执行情况（包括工具调用、输入摘要、完整输出）
- `ResultDoc` 用来索引和展示最终及中间报告

这些观测对象应优先从 `LangGraph` graph state、`LangGraph/LangSmith`
trace 和业务事件中派生，不额外创建新的平行运行时状态系统。

### 16.4 Prompt 观测的真实含义

当前建议明确：

> prompt 观测本质上是上下文构建观测。

也就是说，真正要观测的不是单独一段 prompt 文本，而是：

```text
静态指导层
  - user_prompt
  - guidance_prompt
  ↓
LangGraph graph state
  ↓
当前 step 可见输入
  ↓
上下文整理
  ↓
最终 prompt
```

也就是说，最终 prompt 不是只来自运行时上下文，
还来自 Agent 配置阶段沉淀下来的静态指导层。

因此当前建议在 `agent_runs` 表中记录：

- `input_summary`：输入来源摘要（使用了哪些上游结果，200字以内）
- `tool_calls_json`：工具调用列表

完整 prompt 全文只建议在调试模式下额外保存，不作为默认观测内容。

### 16.5 业务事件最小集合

为了最小入侵，当前建议只在关键状态变化点记录业务事件。

这些事件同时通过 WebSocket 实时推送和写入 `observability_events` 表。

#### Workflow 事件

- `workflow.started`
- `workflow.step_started`
- `workflow.step_completed`
- `workflow.completed`
- `workflow.failed`

#### Department 事件

- `department.started`
- `department.phase_changed`（协作 → 收口 → 文档生成）
- `department.member_completed`
- `department.manager_finalize_started`
- `department.completed`

#### Agent 事件

- `agent.started`
- `agent.tool_called`
- `agent.completed`

#### 文档事件

- `doc.final_result.generating`
- `doc.final_result.completed`

当前建议这些事件只作为旁路记录，不参与主执行流控制。

### 16.6 最小入侵实现原则

当前建议坚持以下约束：

1. 不把大量 append-only 日志塞进 graph state
2. 不让日志系统反过来驱动 Workflow / Department 执行
3. 不默认保存完整 prompt、完整工具载荷、完整 state 快照
4. 运行 trace 优先依赖 `LangGraph / LangSmith`
5. 业务事件日志只记录关键阶段变化
6. 结果留档继续复用 `final_result`

一句话总结：

> 当前系统的可观测性，应建立在 `LangGraph / LangSmith` 的运行追踪之上，
> 再补充业务事件、工具调用和结果文档观测，
> 但不额外发明新的执行或状态框架。

### 16.7 数据库存储定位

当前建议将数据库作为业务可观测性的查询与展示层。

也就是说：

- `LangGraph` graph state 继续负责运行态
- `LangGraph / LangSmith` 继续负责底层 trace
- 数据库负责保存便于查询、筛选、排序和展示的业务观测数据

### 16.8 数据库表设计

当前建议保留 5 张核心表：

> **第一阶段最小集**：只需 `workflow_runs` + `step_runs` + `result_docs` 三张表。
> `agent_runs` 和 `observability_events` 在第二阶段补充。
> 理由：主链跑通只需要 Workflow 级和 Step 级状态追踪 + 结果文档存储。
> Agent 级细节和结构化事件日志在核心流转稳定后再投入。

#### A. `workflow_runs`

用于记录一次 Workflow 运行的总体状态。

建议字段：

- `id`
- `thread_id`
- `workflow_id`
- `status`
- `current_step_id`
- `config_snapshot_json` — 运行时完整配置快照（Agent + Department + Workflow）
- `started_at`
- `ended_at`

#### B. `step_runs`

用于记录一个 Department step 的运行情况（合并原 department_runs + step 级信息）。

建议字段：

- `id`
- `workflow_run_id`
- `step_id`
- `department_id`
- `work_mode`
- `status`
- `manager_id`
- `current_phase` — `collaboration` | `manager_finalize` | `result_generation` | `completed`
- `started_at`
- `ended_at`

#### C. `agent_runs`

用于记录单个 Agent 在 Department 协作中的执行详情。

建议字段：

- `id`
- `step_run_id`
- `agent_id`
- `role` — `member` | `manager` | `judge`
- `status`
- `input_summary` — 输入摘要（200字以内）
- `output_text` — Agent 的完整输出
- `tool_calls_json` — 工具调用记录：`[{ tool_name, args_summary, result_summary, duration_ms, status }]`
- `token_usage_json` — `{ input_tokens, output_tokens }`
- `started_at`
- `ended_at`

#### D. `observability_events`

用于保存结构化事件日志，是时间线和过程回放的核心表。

建议字段：

- `id`
- `workflow_run_id`
- `step_run_id` — 可选
- `agent_run_id` — 可选
- `event_type` — 用于区分 `workflow.*`、`department.*`、`agent.*`、`doc.*`
- `level` — `info` | `warn` | `error`
- `message`
- `payload_json` — 只保存摘要化、结构化信息，不保存重型原文
- `created_at`

其中 `payload_json` 的内容取决于 `event_type`：

- `workflow.step_started` → `{ step_id, department_name }`
- `agent.tool_called` → `{ tool_name, args_summary, duration_ms }`
- `department.phase_changed` → `{ phase, active_agent_id }`
- `doc.final_result.completed` → `{ doc_id, department_id }`

#### E. `result_docs`

用于保存最终和中间文档索引，以及文档正文。

建议字段：

- `id`
- `owner_type` — `workflow` | `department` | `agent`
- `owner_id`
- `doc_type` — `final_result` | `agent_output` | `data_attachment`
- `title`
- `summary`
- `content` — 完整正文
- `created_at`

当前版本建议：

- `final_result` 正文直接入库
- `agent_output` 如需展示，也直接入库
- `data_attachment` 按需入库

这样可以优先保证"方便查阅"这一目标。

> **数据一致性说明**：`final_result` 同时存在于 graph state 的 `upstream_results` 和
> `result_docs` 表中。`result_docs` 是查询展示层，`upstream_results` 是运行流转层。
> 写入时机为 Department 完成时同步写入两处。如需去重，可在 `result_docs` 中只保存摘要和引用，
> 正文通过 `thread_id` + LangGraph `get_state` 查询。但第一阶段建议双写正文，避免额外依赖。

### 16.9 UI 展示建议

当前建议 UI 提供四个主要视图：

- **Workflow 视图**：DAG step 列表、当前执行位置、每个 step 状态、最终文档入口
- **Department 视图**：成员完成情况、当前阶段（协作 / 收口 / 文档生成）、`final_result`
- **Agent 视图**：输入来源摘要、tool 调用摘要、Agent 输出
- **文档视图**：Workflow 最终文档、Department 的 `final_result`、`data_attachment`

视图之间的跳转关系：`Workflow → Department → Agent → 文档`

同时保留快捷路径：`Workflow → 文档`、`Department → 文档`

第一阶段不做：自定义 trace 可视化引擎、复杂日志检索 DSL、全量 prompt 原文浏览器、graph state 全量对比面板。

### 16.10 用户主线

> **编排建议**：本节内容是产品主线定义，不属于可观测性范畴。
> 后续版本建议提升为独立顶级章节（放在设计目标之后）。

产品主界面围绕五条用户主线组织：

```text
创建 Agent → 组建 Department → 构建 Workflow → 运行 Workflow → 查看报告
```

运行 Workflow 页面支持流式输出实时展示（按 Department 分区显示成员执行进度）。

页面布局细节在前端设计阶段确定，当前文档不约束具体分区方式。

### 16.11 第一阶段推荐落地顺序

为了保持最小入侵，当前建议按下面顺序落地：

1. 先补数据库表：
   - `workflow_runs`
   - `step_runs`
   - `agent_runs`
   - `observability_events`
   - `result_docs`
2. 再实现实时 WebSocket 推送
3. UI 第一阶段先做：
   - Workflow 视图
   - Department 视图
   - 文档视图
4. Agent 视图、prompt 调试面板、tool 调试面板放到第二阶段

---

## 17. 错误处理与重试策略

当前版本明确五层错误处理策略。

### 17.1 LLM 调用层

```yaml
llm_call:
  retry:
    max_attempts: 3
    strategy: exponential_backoff    # 1s, 2s, 4s
    retryable_errors:
      - timeout
      - rate_limit
      - server_error_5xx
  on_exhausted:
    action: mark_agent_failed
    propagate_to: department
```

### 17.2 工具调用层

```yaml
tool_call:
  retry:
    max_attempts: 2
    strategy: fixed_interval         # 2s
    retryable_errors:
      - timeout
      - connection_error
  on_exhausted:
    action: return_tool_unavailable
    # 返回工具不可用提示给 LLM
    # LLM 可以选择跳过该工具继续推理，或用其他工具替代
```

### 17.3 Agent 层

```yaml
agent_failure:
  policy: report_to_manager
  # Agent 执行被标记为 failed 后：
  # manager 在收口时看到该成员失败的信息
  # manager 自行决定是否能基于其他成员的结果完成收口
  # 如果 manager 在收口时也判断无法完成，则 Department 标记为 failed
```

### 17.4 Department 层

```yaml
department_failure:
  default_policy: fail_workflow
  configurable: true
  policies:
    fail_workflow:
      description: Department 失败导致 Workflow 终止，记录失败原因
    skip_and_continue:
      description: 跳过失败的 step，下游缺少该上游输入
      downstream_behavior: |
        下游 Department 的 prompt 中注入提示：
        "注意：上游 step [X] 执行失败，相关数据缺失，请基于现有信息工作"
    retry_department:
      description: 重新执行整个 Department
      max_retries: 1
      requires: checkpointer
      # ⚠️ 第二阶段能力：依赖 Department 内部迁移为 LangGraph 子图后才能正确实现
      # checkpoint 恢复。第一阶段 Department 内部为纯 Python 实现，不在
      # checkpointer 覆盖范围内，无法可靠回退到 Department 执行前的状态。
      # 第一阶段只支持 fail_workflow 和 skip_and_continue。
```

### 17.5 Workflow 级配置覆盖

```yaml
# 在 workflow 配置中按 step 指定失败策略
steps:
  - id: data_research
    uses: data_research_dept
    on_failure: fail_workflow       # 数据搜集是基础，必须成功

  - id: research
    uses: research_dept
    on_failure: skip_and_continue   # 研究失败还可以继续辩论

  - id: debate
    uses: debate_dept
    on_failure: fail_workflow       # 辩论失败则终止

  - id: risk
    uses: risk_dept
    on_failure: fail_workflow       # 风控是必须步骤
```

### 17.6 错误级联链

五层错误处理之间的传播路径：

```text
LLM 调用失败
  → 重试 3 次（exponential_backoff）
  → 耗尽 → mark_agent_failed
        ↓
工具调用失败
  → 重试 2 次（fixed_interval）
  → 耗尽 → return_tool_unavailable → LLM 收到提示，可换工具或跳过
  → 如果 LLM 后续调用也失败 → mark_agent_failed
        ↓
Agent 标记 failed
  → 框架在 Agent 执行上下文中记录失败状态
  → Department 协作继续推进到下一个成员（sequential）或继续攻防（debate）
  → Manager 收口时，prompt 中自动注入成员失败信息：
    "[成员 X 执行失败，未产出分析结果]"
  → Manager 基于现有信息决定能否完成收口
  → 如果 Manager 自身也失败 → Department 标记 failed
        ↓
Department 标记 failed
  → 查询 step 配置的 on_failure 策略
  → fail_workflow：Workflow 终止
  → skip_and_continue：下游收到占位结果包
  → retry_department（二阶）：checkpoint 回滚重试
```

关键规则：
- **Agent 失败不自动终止 Department**：交给 Manager 决定（Manager 可能基于其他成员的结果完成收口）
- **工具失败不自动终止 Agent**：LLM 收到"工具不可用"提示后可自行调整策略
- **Department 失败的影响范围由 Workflow 配置决定**：不同 step 可配置不同策略
- **Manager 失败 = Department 失败**：Manager 是收口的唯一出口，Manager 失败意味着 Department 无法生成 `final_result`

### 17.7 关键设计决策

- 不做自动重试循环（避免陷入无限重试）
- Agent 级失败由 manager 兜底处理（manager 在收口时能看到哪些成员失败了）
- Department 级失败默认终止 Workflow（安全优先），但允许配置为跳过
- 错误信息通过 `observability_events` 表记录，不塞进 graph state

---

## 18. 这版设计的优点

### 18.1 用户心智统一

用户理解的是：分析师、部门、工作流。而不是复杂底层结构。

### 18.2 Department 抽象成立

Department 内部复杂度被封装，对外通过 `final_result` + 可选 `data_attachments` 稳定交付。

同时：

- 用户仍可直接使用单个 Agent（自动包装为单人 Department，走简化路径）
- 运行时不会破坏 Department 作为统一执行边界的设计

### 18.3 主流转简单

下游默认只看上游最新结果包中的 `final_result` 和 `data_attachments`，
不会一上来就被上游内部过程淹没。

### 18.4 数据不丢失

通过数据采集与分析分离 + `data_attachments` 独立传递，
原始数据从一开始就独立存在，不会在 LLM 总结过程中被压缩或丢失。

### 18.5 自由度保留

虽然默认流转简单，但系统仍然保留：

- 历史读取能力（`upstream_results`）
- 完整的可观测性记录（数据库中的运行历史和中间产物）

### 18.6 工作模式可扩展

通过统一的 `WorkMode` 接口和注册表，新增协作模式只需实现两个方法，
外层的 manager 收口和结果生成完全不用动。

### 18.7 错误可控

五层错误处理策略，每层独立，按 step 可配置失败策略，
避免一个失败拖垮整个 Workflow。

---

## 19. 当前版本明确不做的事

为了避免过度设计，当前版本明确不做以下内容：

- 不做双文档发布模型（`published_outputs` 取消，用 `data_attachments` 替代数据传递需求）
- 不做复杂的 protocol 字段级 DSL
- 不让下游默认读取上游全部内部过程
- 不让用户直接配置复杂状态结构
- 不引入独立的上下文框架层（上下文整理只用轻量辅助函数完成）
- 不在第一阶段把 Department 内部做成 LangGraph 子图
- 不做可见性隔离机制（用上下文注入替代）
- 不做配置热更新（运行中的 Workflow 使用启动时的配置快照）

当前优先级很明确：

> 先把 Department 对外发布和 Workflow 流转主链打通。

---

## 20. 当前推荐结论

当前阶段建议正式采用以下版本：

1. 用户模型保留 `Agent / Department / Workflow`
2. Workflow 外层使用 `LangGraph` 按 DAG 串联 step，支持并行分支（通过 `Send()` + reducer 合并）
3. Workflow 中的单个 Agent step 在运行时自动包装成单人 Department，走简化路径（包含 `data_attachments` 收集）
4. Department 内部协作完成后，由 manager 负责收口并触发一次 LLM 整理生成 `final_result`
5. debate 模式下 judge 和 manager 角色分离，judge 负责裁决，manager 负责正式文档
6. `final_result` 是 Department 的正式结果文档，同时也是下游默认消费对象
7. `data_attachments` 作为可选的结构化数据附件独立传递，由系统从工具调用返回中自动收集
8. `latest_upstream_results` 由 Workflow 调度层在 step 执行前根据 topology 计算注入，不是 LangGraph 原生可见性过滤
9. `upstream_results` 保存完整的上游历史结果包池，使用 reducer 支持并行合并
10. 下游 Agent 只通过 `latest_upstream_results` 消费上游输出，当前版本不提供额外补读工具
11. 第一个 step（无上游依赖）的输入来源是 `state["run"]["user_input"]`
12. Workflow 最终输出为 DAG 终端节点的结果包集合
13. 错误处理分五层，Department 失败策略按 step 可配置，失败 step 在下游以占位结果包表示
14. 工作模式通过统一的 `WorkMode` 接口扩展，注册即可用，具体参数签名在实现时确定
15. Department 内部第一阶段用纯 Python 实现，第二阶段迁移为 LangGraph 子图
16. Department 内部运行状态和中间产物不进 graph state，只写数据库
17. 每次 Workflow 运行启动时快照完整配置，绑定到 `workflow_runs` 记录

一句话总结：

> Workflow 外层按 `LangGraph` DAG 串联 step，step 在运行时统一落成 Department 执行节点；
> Department 内部按 `WorkMode` 接口协作并对外输出结果包（`final_result` + 可选 `data_attachments`）；
> 这些结果包通过 `LangGraph` graph state 流转，下游只消费调度层注入的 `latest_upstream_results`。
