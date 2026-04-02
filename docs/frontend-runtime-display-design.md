# 前端运行态展示设计文档

日期：2026-04-02

适用范围：Neo Stock Team Workflow 运行详情页、运行中页面、SSE 实时展示链路

---

## 1. 文档目的

本文档单独讨论“前端运行态展示”这一层，不讨论 Agent 编排、Department 业务逻辑或 LLM 接入细节。

目标是回答三个问题：

1. 当前项目在运行态展示上已经具备什么能力
2. `TradingAgents-AShare` 在展示层有哪些值得借鉴的做法
3. 我们应该如何在现有代码结构上演进，而不是重做一套全新页面

这份文档的结论是：

- 当前项目的运行态底座已经足够好，尤其是 `SSE + run-store + DAG + timeline + docs` 这一层
- 真正需要补强的不是“再做一张图”，而是把运行过程组织成用户能看懂、能追踪、能回放的展示体系
- 演进重点应放在“阶段感、角色感、辩论感、结果感”四个维度

---

## 2. 当前现状

### 2.1 已有能力

当前项目已经具备一套清晰的运行态基础设施：

- 运行详情页负责聚合 Workflow、Step、Docs 与 SSE 事件  
  参考：`frontend/src/app/(dashboard)/runs/[id]/page.tsx`
- 运行态采用 SSE 直连后端，支持 `last_seq` 续传  
  参考：`frontend/src/hooks/use-sse.ts`  
  参考：`frontend/src/lib/sse-client.ts`
- 前端有独立的运行态 store，用于维护事件流、逐字输出、Step 状态、动态发现的 Department  
  参考：`frontend/src/stores/run-store.ts`
- 运行详情已经拆成 4 个视角：概览、输出流、时间线、报告  
  参考：`frontend/src/app/(dashboard)/runs/[id]/page.tsx`
- Workflow 拓扑图已经能承担“结构视图 + 状态高亮”的职责  
  参考：`frontend/src/components/workflows/dag-preview.tsx`
- 输出流与时间线已经有基本组件承接  
  参考：`frontend/src/components/runs/run-split-view.tsx`  
  参考：`frontend/src/components/runs/streaming-panel.tsx`  
  参考：`frontend/src/components/runs/run-timeline-view.tsx`

### 2.2 当前展示上的短板

虽然底座不错，但从用户视角看，当前运行态仍然偏“工程调试视图”，还没有完全变成“研究协作视图”。

主要问题：

1. 缺少“全局阶段感”

用户能看到节点状态，但不容易一眼知道当前运行处于哪个阶段，例如：

- 正在拉起哪个 Department
- 当前是在成员协作阶段，还是 manager 收口阶段
- Workflow 整体还剩多少关键阶段

2. 缺少“角色感”

现在右侧输出流按 Department 分组是对的，但一个 Department 内部如果有多个成员、manager、judge，当前前端没有很好地把这些角色重新组织出来。

3. 缺少“辩论感”

后端已经有：

- `debate.round_start`
- `debate.judge_evaluation`
- `debate.judge_verdict`

但前端现在主要仍是线性时间线，没有把 debate 模式塑造成一个可读的“对抗过程”。

4. 缺少“结果感”

报告 Tab 能看最终文档，附件也能看，但用户在运行完成前后，缺少一个中间层：

- 本轮研究给出了什么结论
- 哪个 Department 贡献了什么
- 当前是否已有可读摘要

5. 输出流组件过于“原始文本化”

`streaming-panel` 当前直接渲染 `department_id -> delta` 的 Markdown 累积文本，这能用，但无法表达：

- 成员切换
- 工具调用片段
- manager 收口边界
- 辩论轮次切片

---

## 3. TradingAgents-AShare 的可借鉴点

`TradingAgents-AShare` 最值得借鉴的不是它的 Agent 数量，而是它把运行态做成了“可观看的协作过程”。

重点参考：

- `frontend/src/hooks/useSSE.ts`
- `frontend/src/components/TaskProgressBanner.tsx`
- `frontend/src/components/DebateDrawer.tsx`
- `frontend/src/utils/progressFeedback.ts`

### 3.1 可借鉴点一：显式进度反馈

它会把复杂运行过程映射成用户能理解的进度状态：

- 正在连接
- 正在协作
- 已完成
- 出错

而不是单纯依赖日志滚动。

这对当前项目的启发是：

- 运行态页顶部应该有一个“运行阶段条”
- 不需要伪造精确百分比，但需要给出“阶段 + 文案 + 关键说明”

### 3.2 可借鉴点二：把辩论过程做成独立视图

它的 debate 不是一堆日志，而是可展开的专门抽屉。

这对当前项目非常合适，因为我们的后端已经有 debate 事件类型，说明数据形态已经具备，只是前端没有专门承接。

### 3.3 可借鉴点三：按角色展示流式输出

它会区分：

- 某个 Agent 开始工作
- 某个 Agent 的 token 正在输出
- 某个 Agent 完成

这比单纯把所有内容堆在一起更符合“协作系统”的用户认知。

### 3.4 可借鉴点四：运行态不只服务于“当下看”，还服务于“事后复盘”

它的运行展示与报告沉淀、结构化结果、跟踪看板是连起来的。

这说明一个重要产品原则：

- 运行态页面不能只是临时直播页
- 它还应该是“最终结果形成过程”的解释层

---

## 4. 设计目标

本次前端运行态展示改造，目标不是追求华丽，而是解决以下 4 件事：

1. 让用户在 5 秒内看懂“现在运行到哪里了”
2. 让用户能区分“拓扑结构”、“执行过程”、“协作内容”、“最终产物”
3. 让 debate 模式具备独立、可读、可回放的展示形态
4. 让运行结果从“日志结束”自然过渡到“研究结论”

---

## 5. 目标信息架构

建议继续保留当前 4 个一级 Tab，不推翻现有页面结构：

1. `概览`
2. `输出流`
3. `时间线`
4. `报告`

原因：

- 现有信息架构已经合理
- 用户心智成本低
- 当前组件已基本成型

但是每个 Tab 的职责需要进一步明确。

### 5.1 概览 Tab

职责：一眼看清当前运行状态，不追求细节。

建议包含：

- 顶部运行阶段 Banner
- Workflow DAG 状态图
- 关键摘要卡片
- Step 状态列表
- 失败原因卡片

其中“关键摘要卡片”建议新增，展示：

- 当前状态
- 当前 Step
- 已完成 Step 数 / 总 Step 数
- 已发现 Department 数
- 是否存在活跃流式输出

### 5.2 输出流 Tab

职责：看“谁正在说什么”，强调协作过程。

建议从当前的“每个 Department 一个 Markdown 面板”演进为：

- Department 级卡片保留
- 卡片内增加角色分段
- 有 manager/judge 时显式分段
- debate Department 额外提供“打开辩论视图”入口

### 5.3 时间线 Tab

职责：做运行复盘，不承载完整文本内容。

建议：

- 保留现有事件列表
- 增强事件聚类与文案
- debate 事件单独高亮
- tool 事件与 llm 事件弱化，Department/Workflow 事件强化

### 5.4 报告 Tab

职责：展示最终产物。

建议：

- 保留最终 Markdown 报告
- 保留数据附件
- 增加“运行摘要卡片”作为最终报告的上方摘要层

---

## 6. 目标交互设计

### 6.1 运行阶段 Banner

新增组件建议：`frontend/src/components/runs/run-progress-banner.tsx`

作用：

- 在页面顶部固定显示当前运行阶段
- 对运行中、成功、失败、取消给出不同视觉反馈

推荐状态模型：

- `idle`
- `connecting`
- `running`
- `streaming`
- `completed`
- `failed`
- `cancelled`

推荐文案来源优先级：

1. Workflow 终态事件
2. 当前活跃 Step
3. 是否存在活跃 `agent.streaming_delta`
4. 默认提示

示例文案：

- 正在连接运行事件流
- 正在执行 `step_research`
- `研究部门` 正在输出中
- Workflow 已完成
- Workflow 执行失败

### 6.2 DAG 与流式输出联动

当前 `DagPreview` 已经支持：

- 状态着色
- 节点点击筛选

建议继续增强，但不重做：

- 当前选中 Step 时，右侧输出流只显示对应 Step 的 Department
- 当前运行 Step 在 DAG 中使用更强视觉强调
- 当前 streaming 的 Step 在边线或节点上显示轻微动态反馈

### 6.3 Department 流式卡片

当前 `StreamingPanel` 是最适合继续演进的点。

建议新增展示层级：

- 卡片头：Department 名称、Step 状态、是否流式中
- 卡片主体：按角色或阶段分组
- 卡片底部：可跳转到时间线中的对应事件片段

推荐的数据分段规则：

1. `department.member_start` 开新段
2. `department.member_completed` 结束成员段
3. `department.manager_start` 开 manager 段
4. `department.completed` 结束 Department 段

对于非 debate 的 `sequential` 模式，最小展示单元建议是：

- 成员 1
- 成员 2
- ...
- Manager

而不是只有一个累计 Markdown 字符串。

### 6.4 Debate 抽屉

新增组件建议：`frontend/src/components/runs/debate-drawer.tsx`

定位：

- 只服务于 `debate` Department
- 从输出流卡片或时间线事件中打开

内容建议：

- 轮次时间线
- 正方 / 反方 / judge 分栏或交错展示
- judge 评估与最终裁决高亮

数据来源建议：

- 直接从 `run-store.events` 中按 `department_id` + debate 事件筛选
- 不单独请求后端新接口

这样做的优点是：

- 不增加额外 API 复杂度
- 与现有 SSE 回放天然一致

---

## 7. 前端状态设计

当前 `run-store` 的方向是对的，但还偏“低层事件缓存”。建议在其上增加派生层，而不是把所有逻辑继续堆进页面。

### 7.1 当前 store 适合保留的部分

- `events`
- `streamingDeltas`
- `streamingActive`
- `stepStatuses`
- `discoveredDepartments`

### 7.2 建议新增的派生数据

建议新增 selector 或派生函数，而不是直接往 store 中写死更多重复状态：

- `activeStepId`
- `activeDepartmentIds`
- `runPhase`
- `departmentStreams`
- `debateGroups`
- `eventTimelineGroups`

推荐做法：

- 原始事件仍存 `events`
- 复杂 UI 所需结构由 selector 计算

原因：

- 降低事件更新时的状态同步复杂度
- 避免 store 中同时维护原始事件和多份冗余聚合结果

### 7.3 Department Stream ViewModel

建议定义一个前端 ViewModel：

```ts
interface DepartmentStreamSection {
  kind: "member" | "manager" | "judge" | "system";
  agentId?: string;
  agentName?: string;
  startedAtSeq?: number;
  endedAtSeq?: number;
  content: string;
  isStreaming: boolean;
}

interface DepartmentStreamViewModel {
  departmentId: string;
  departmentName: string;
  stepId?: string;
  status: "pending" | "running" | "completed" | "failed";
  sections: DepartmentStreamSection[];
  hasDebate: boolean;
}
```

这个 ViewModel 是后续输出流 UI 的关键。

---

## 8. 事件到 UI 的映射建议

当前前端已经消费 SSE 事件，但展示语义还不够完整。建议按下面的原则做映射。

### 8.1 Workflow 级事件

- `workflow.started`
  - 更新 Banner 为运行中
- `workflow.completed`
  - Banner 成功收口
  - 关闭流式状态
- `workflow.failed`
  - Banner 失败
  - 显示失败原因
- `workflow.cancelled`
  - Banner 取消

### 8.2 Department 级事件

- `department.start`
  - 标记 Step = running
  - 创建或激活 Department 卡片
- `department.member_start`
  - 在卡片内部新建成员段
- `department.member_completed`
  - 成员段封口
- `department.manager_start`
  - 切换到 manager 段
- `department.completed`
  - 卡片完成

### 8.3 Agent 级事件

- `agent.llm_start`
  - 某段进入流式中
- `agent.streaming_delta`
  - 累积到当前段
- `agent.llm_end`
  - 当前段停止流式
- `agent.tool_calling`
  - 可在时间线里显示，默认不打断主文本流
- `agent.tool_result`
  - 同上
- `agent.completed`
  - 当前角色段可标记完成

### 8.4 Debate 级事件

- `debate.round_start`
  - 新建轮次块
- `debate.judge_evaluation`
  - 轮次评估卡片
- `debate.judge_verdict`
  - 最终裁决高亮

---

## 9. 组件改造建议

### 9.1 保留并增强的组件

- `frontend/src/components/workflows/dag-preview.tsx`
  - 保留
  - 增强当前运行高亮与选择联动

- `frontend/src/components/runs/run-split-view.tsx`
  - 保留
  - 从“左右两栏容器”升级为“运行协作主视图”

- `frontend/src/components/runs/run-timeline-view.tsx`
  - 保留
  - 增强事件文案和聚类

- `frontend/src/components/runs/streaming-panel.tsx`
  - 不建议继续作为最终复杂展示组件
  - 建议拆分为更细粒度组件后重组

### 9.2 新增组件建议

- `run-progress-banner.tsx`
  - 顶部阶段反馈

- `run-summary-cards.tsx`
  - 概览卡片区

- `department-stream-card.tsx`
  - 替代当前简单 `StreamingPanel`

- `department-stream-section.tsx`
  - 渲染成员 / manager / judge 单段内容

- `debate-drawer.tsx`
  - debate 专属细节视图

- `timeline-event-group.tsx`
  - 时间线聚类行

### 9.3 建议不要做的事

- 不要把所有事件解析逻辑写进 `page.tsx`
- 不要让 `run-store` 存放太多已经聚合完成的 UI 冗余状态
- 不要为 debate 单独做一套完全平行的 run 页面

---

## 10. 分阶段实施建议

### Phase 1：低风险增强

目标：不改整体结构，先让页面更“能看”。

工作内容：

- 增加 `run-progress-banner`
- 增加概览摘要卡片
- 强化 `RunTimelineView` 文案与状态表现
- `DagPreview` 与右侧输出流联动保持一致

预期收益：

- 用户更容易理解当前运行状态
- 改动成本低
- 不依赖后端新增接口

### Phase 2：输出流重构

目标：让 Department 协作过程可读。

工作内容：

- 将 `streaming-panel` 重构为 `department-stream-card`
- 引入按角色分段的 Department 流模型
- 对 manager/judge 做显式分段展示

预期收益：

- 输出流从“文本监视器”升级为“协作面板”

### Phase 3：debate 专项展示

目标：让 debate 模式具备独立体验。

工作内容：

- 新增 `debate-drawer`
- 基于现有 SSE 事件重建轮次视图
- 从时间线 / 输出流进入辩论详情

预期收益：

- debate 成为产品亮点，而不是隐藏在日志中的实现细节

### Phase 4：结果态融合

目标：把运行态和最终产物连起来。

工作内容：

- 在报告 Tab 顶部加入运行摘要
- 将 `result_docs` 与运行过程做更明确关联
- 在最终页面展示“哪个 Department 产出了哪些关键附件”

预期收益：

- 运行态不再只是直播页面，而是结果形成过程的说明页

---

## 11. 后端协作边界

本设计以“前端优先消费现有事件”为原则，不强依赖后端重构。

但如果要把体验做扎实，建议后端后续补充以下增强点：

1. 在更多事件里补全 `department_id / department_name / agent_id / agent_name`
2. 对 `agent.streaming_delta` 保持稳定的归属字段
3. debate 事件中补充 `round`、角色标识和可读摘要
4. Step/Department 完成事件里附带更稳定的失败标记与 phase 信息

注意：

- 这不是要求先改后端
- 前端应先基于现有字段做第一轮改造
- 后端增强只作为第二阶段体验加固

---

## 12. 非目标

本轮运行态展示设计不包含：

- 重写 Workflow 编辑器
- 修改 Department / Workflow 执行语义
- 新增复杂动画编排系统
- 为所有事件引入新的持久化格式
- 做成 TradingAgents 那种固定角色剧场化页面

原因很简单：

- 当前项目是“可配置 Workflow 平台”，不是固定角色分析产品
- 展示层应增强用户理解，不应反过来绑死执行模型

---

## 13. 结论

当前项目前端运行态展示的最佳演进方向不是“大拆大建”，而是：

1. 保留现有 `概览 / 输出流 / 时间线 / 报告` 结构
2. 在此基础上补足阶段感、角色感、辩论感、结果感
3. 用事件派生层重构展示，而不是重写底层 store
4. 让 `debate` 成为专门视图，让 `run` 成为真正可复盘的研究页面

一句话总结：

> 我们不需要复制 `TradingAgents-AShare` 的整套前端，只需要把它在“运行过程可视化”上的产品经验，嫁接到当前已经更清晰的 Workflow 运行底座上。
