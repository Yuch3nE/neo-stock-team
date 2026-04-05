# Workflow Collector V1 设计

## 1. 背景

当前系统虽然已经具备工具调用、`data_attachments`、上游结果流转等能力，但“数据采集层”仍然停留在推荐实践和 prompt 约定里，没有作为用户可操作、可观察、可挂载的正式能力存在。

用户这次明确要的是一期可落地方案，而不是一步到位的复杂调度系统：

- 用户可以手动创建一个 `Collector`
- `Collector` 的 prompt 一部分来自系统自动汇总后续节点需求，一部分来自用户手动填写
- `Collector` 的工具池由用户手动选择，但具体调用哪些工具、按什么顺序调用，由 LLM 在这个允许池内决定
- 创建或编辑 Workflow 时，用户可以手动选择是否挂载某个 `Collector`
- `Collector` 在所有用户 step 之前执行
- 一些基础工具只在 `Collector` 阶段使用，后续节点不再暴露，减少乱调用

因此，一期需要的是一个 **半手动、强可控、可复用的 Workflow 前置 Collector 资源**。

## 2. 目标

### 2.1 产品目标

- 让用户显式拥有“前置数据准备器”，而不是依赖普通 Agent 的隐式 prompt 约定
- 让 Workflow 能可选挂载一个 Collector，并在运行时稳定先执行
- 让 Collector 输出结构化数据附件，供后续节点直接消费
- 让基础工具优先在 Collector 阶段被使用，并能从后续节点工具集中剥离

### 2.2 工程目标

- 尽量复用现有 Agent 执行链、`result_docs`、`step_runs`、`upstream_results` 基础设施
- 不在一期引入复杂的 per-step 动态工具授权系统
- 不引入新的运行态上下文分发体系，优先复用已有 `latest_upstream_results`

## 3. 非目标

- 不做“系统自动规划工具分配到每个 step”的复杂编排器
- 不做用户上传自定义 Python 代码执行
- 不做按 step 动态授权、细粒度工具路由
- 不让 Collector 直接替代 Department 或普通 Agent
- 不在一期支持多个 Collector 叠加挂载

## 4. 一期边界

### 4.1 Collector 的角色

Collector 是一个独立于 Agent 的轻量资源，但它不是通用 Agent 的变体。它只承担三件事：

- 在 Workflow 执行前理解后续节点需要什么数据
- 在用户选定的工具池中调用必要工具
- 输出摘要和结构化数据附件给后续节点消费

### 4.2 用户控制方式

用户在一期可控制：

- `name`
- `description`
- `guidance_prompt`
- `model_config`
- `tool_sources`
- `exclusive_tool_sources`

用户在一期不可控制：

- 底层系统 prompt
- 输出 schema
- 隐藏首节点注入逻辑
- 动态按 step 授权策略

## 5. 数据模型

### 5.1 Collector 资源

建议的数据字段：

- `id`
- `name`
- `description`
- `guidance_prompt`
- `model_config`
- `tool_sources`
- `exclusive_tool_sources`
- `owner_id`
- `created_at`
- `updated_at`

其中：

- `tool_sources` 表示 Collector 本次可使用的工具允许池
- `exclusive_tool_sources` 表示本次运行里应从后续节点工具集中移除的工具集合

### 5.2 Workflow 绑定关系

Workflow 新增：

- `collector_id: str | None`

语义：

- 为空：不启用 Collector
- 非空：运行时挂载该 Collector

### 5.3 运行表补充

为支持运行时可追踪，建议补充：

- `step_runs.collector_id`：仅隐藏 `__collector__` step 有值
- `result_docs.source_type`：新增 `collector`

## 6. Prompt 设计

Collector 最终运行 prompt 由四段组成：

1. 系统固定 Collector Prompt
2. 自动生成的 Workflow 节点需求摘要
3. 用户填写的 `guidance_prompt`
4. 本次运行的 `user_input`

### 6.1 自动摘要内容

系统自动摘要只使用“节点画像”，不直接拼接完整 `system_prompt`。摘要来源包括：

- step 类型：`agent` / `department`
- Agent 的 `role_description`
- Department 的 `objective`
- Department 的 `work_mode`
- 节点声明工具的简短能力描述

### 6.2 用户 Guidance 的职责

用户的 `guidance_prompt` 用来补充：

- 采集优先级
- 哪类数据必须覆盖
- 某些工具的使用顺序
- 不希望重复调用的路径

## 7. 工具策略

### 7.1 Collector 工具选择

一期采用：

- 用户手动选 Collector 的允许池
- LLM 在允许池中决定具体调用哪些工具

也就是说：

- “可用范围”由用户定
- “实际使用决策”由 LLM 定

### 7.2 Collector 专属工具剥离

一期不做动态按 step 分配，只做全局剥离：

- 若工具出现在 `exclusive_tool_sources`
- 当前 Workflow 又挂载了该 Collector
- 则本次运行中，后续所有用户 step 的有效工具集都要移除这些工具

公式：

```text
effective_tools = declared_tools - exclusive_tool_sources
```

这里采用精确匹配，不做标签推断和相似工具合并。

## 8. 运行时设计

### 8.1 隐藏首节点

一期不增加新的 graph state 分发体系，而是在运行时自动注入隐藏 step：

- step id: `__collector__`

执行规则：

1. 若 Workflow 配置了 `collector_id`
2. 则构建运行图时插入 `__collector__`
3. 并把 `__collector__` 追加到所有用户 step 的直接依赖中

这样每个后续 step 都能通过现有 `latest_upstream_results` 机制直接看到 Collector 结果。

### 8.2 执行器复用

一期建议复用现有 Agent 执行链：

- Collector 使用自己的 `model_config`
- Collector 使用自己的 `tool_sources`
- 执行结果仍落成统一结果包

但 Collector 的 prompt 规则、工具剥离规则、挂载方式由 Workflow runtime 单独负责。

## 9. 输出设计

Collector 的主要产物是：

- `final_result`
- `data_attachments`

其中：

- `final_result` 是简短摘要，说明已经采集了哪些数据、服务哪些后续节点、是否存在缺口
- `data_attachments` 是真正的主产物，供后续 step 直接消费

Collector 结果写入：

- `step_runs`
- `result_docs`
- `upstream_results["__collector__"]`

## 10. 前端设计

### 10.1 Collector 管理页

一期新增独立 Collector 管理页，表单字段包括：

- 名称
- 描述
- 模型
- guidance prompt
- 工具池
- Collector 专属工具

### 10.2 Workflow 编辑页

一期在 Workflow 创建/编辑页增加：

- `Collector` 下拉选择器
- 可选挂载提示

若已挂载：

- DAG 预览中显示一个只读的系统首节点 `Collector`
- 该节点仅做展示，不参与用户自由拖拽编辑

## 11. YAML 设计

支持：

```yaml
version: "1"

collectors:
  - id: market_collector
    name: 市场预采集器
    guidance_prompt: |
      先覆盖基础行情和财务，再补充新闻与公告摘要。
    model:
      provider: openai
      model: gpt-4o
    tool_sources:
      - type: local
        name: search_stock_info
      - type: local
        name: get_financial_data
    exclusive_tool_sources:
      - type: local
        name: search_stock_info

workflow:
  name: 股票深度分析
  collector_id: market_collector
  steps:
    - id: research
      department: research_dept
```

## 12. 风险与取舍

### 12.1 为什么不直接做复杂动态授权

因为一期最重要的是：

- 先让 Collector 成为正式可用能力
- 先让 Workflow 前置采集链跑通
- 先把基础工具从后续节点收掉

如果直接做 per-step 动态授权，会显著增加：

- 状态复杂度
- UI 配置复杂度
- 调试难度
- 测试成本

### 12.2 为什么用隐藏首节点

因为这能最大化复用现有：

- `upstream_results`
- `latest_upstream_results`
- `result_docs`
- `step_runs`

并且无需在一期再发明第二套 Collector 上下文通道。

## 13. 二期升级路径

二期可以在当前模型上继续演进，而不需要推翻重来：

- 增加 Collector Planner / Executor 双层结构
- 支持按 step 动态工具授权
- 支持 scoped attachments
- 支持更强的 Collector 运行态可视化
- 支持部分数据失败继续执行

也就是说：

- 一期是半手动、强可控的 Collector V1
- 二期再向智能化 Workflow 编排器演进
