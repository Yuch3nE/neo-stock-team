# 工作台 UI 重构设计

## 1. 背景

当前前端已经基于 `shadcn/ui`（`base-nova`，`base` primitives）搭建了基础组件层，但高交互页面仍存在明显的 UI 语法分裂问题，尤其集中在以下路径：

- `board`
- `workspace`
- `runs/[id]`
- `workflows/[id]/run`

这些页面混用了 `Card`、手写容器、原始颜色类、散装空态与重复的状态映射逻辑，导致：

- 同一工作台中的信息层级不稳定，主次不够清晰
- 状态表达缺少统一语义，选中态与业务态容易混淆
- 页面可以用，但不像同一套产品
- 后续迭代时容易继续复制非标准写法

本次设计目标不是“全站换皮”，而是建立一层 **工作台专用 UI 语法**，在不改变业务数据流和交互核心逻辑的前提下，统一工作台页面的布局、状态、空态与组合方式。

## 2. 目标

### 2.1 业务目标

- 提升高交互页面的可读性与产品感
- 让关键状态、当前焦点、阶段推进关系更容易扫读
- 为后续工作台能力迭代提供稳定的 UI 壳层

### 2.2 工程目标

- 将工作台页统一收敛到 `shadcn/ui` 的官方组件和组合模式
- 消除野生面板、散装状态块、重复空态、原始颜色类
- 将状态语义与交互态从页面组件中抽离，降低重复逻辑
- 保持业务模型、接口协议、SSE 与 store 结构不变

## 3. 非目标

- 不进行全站视觉品牌重塑
- 不重写图引擎、流式渲染机制或业务建模逻辑
- 不在本轮引入新的前端测试框架
- 不把所有表单页、列表页一起纳入第一阶段改造
- 不为了抽象而新增大而全的设计系统层

## 4. 设计约束

### 4.1 shadcn 约束

本次重构以当前项目的 `shadcn/ui` 体系为唯一组件规范来源。

硬约束如下：

- 优先使用 **当前已安装组件**
- 若当前页面缺少合适组件，优先补充 **官方 registry 中可用组件**
- 不再新增“仅为当前页面服务”的野生 UI primitive
- 自定义组件仅允许作为 **业务组合层** 存在，不允许重新发明基础控件

### 4.2 当前已安装组件

已安装并可直接复用的组件包括：

- `alert-dialog`
- `badge`
- `button`
- `card`
- `checkbox`
- `command`
- `dialog`
- `dropdown-menu`
- `input-group`
- `input`
- `label`
- `popover`
- `scroll-area`
- `separator`
- `skeleton`
- `sonner`
- `table`
- `tabs`
- `textarea`

### 4.3 本轮允许补充的官方组件

根据 `shadcn` 官方 registry 检查结果，本轮可以通过 CLI 补充并使用的官方组件包括：

- `@shadcn/empty`
- `@shadcn/alert`

补充原则：

- 只有在官方组件确实能消灭重复手写结构时才引入
- 引入后必须直接用于统一页面语法，不允许“装了不用”

## 5. 当前问题归纳

### 5.1 结构问题

- `board`、`workspace`、`runs/[id]` 等页面头部结构不统一
- 主画布区、流式输出区、状态区没有共享布局语法
- 同类信息块在不同文件里用不同容器组织

### 5.2 视觉问题

- 存在 `bg-slate-*`、`text-blue-500`、`text-green-500` 等原始颜色类
- 存在 `space-y-*`、`space-x-*` 这类不符合当前 shadcn 规范的写法
- 同一类卡片边框、背景、阴影、标题层级不一致

### 5.3 语义问题

- `pending/running/completed/failed` 的视觉映射分散在多个文件
- 业务状态与交互状态混写，容易把“选中”误读成“运行中”
- 空态、等待态、筛选为空、局部失败态文案和结构不统一

## 6. 目标视觉方向

本轮采用“**折中型控制台**”风格：

- 保持高信息密度，方便快速扫读
- 重点区域增强层级与质感，提升产品感
- 不走纯后台表单堆叠路线
- 不走展示站式大留白和重装饰路线

## 7. 整体架构

工作台页面统一收敛到如下层级：

```text
工作台页面
  └── Workspace Shell
      ├── Page Hero / Header
      ├── Panel Section
      ├── Metric Strip
      ├── Graph Panel
      ├── Stream Panel
      └── Empty / Loading / Error State
```

职责边界如下：

- `shadcn/ui/*`
  - 负责基础原子组件
- `workspace-* / panel-*`
  - 负责高交互页面的布局与组合规范
- 页面组件
  - 负责拼装业务视图，不重复定义视觉语言

## 8. 组件策略

### 8.1 基础原则

- 先复用已有 `Card`、`Badge`、`Tabs`、`Separator`、`ScrollArea`、`Skeleton`
- 需要统一空态时优先使用官方 `Empty`
- 需要提示/说明型 callout 时优先使用官方 `Alert`
- 页面中的布局类只用于布局，不直接覆写组件的语义颜色和排版基调

### 8.2 新增业务组合层组件

以下组件允许新增，但都必须基于官方 shadcn 组件组合，而非自研 primitive。

#### `workspace-shell`

职责：

- 统一页面级骨架
- 统一标题区、摘要区、主体区的宽度、外边距与纵向节奏
- 承接整页 loading / empty / error 的布局出口

建议底层组合：

- `Card`
- `Separator`
- `Skeleton`
- `Alert`

#### `workspace-panel`

职责：

- 统一工作台面板的容器语法
- 统一 Header / Content / Footer 的组织方式
- 定义 `default / muted / highlight / danger` 这类业务层面板变体

建议底层组合：

- `Card`
- `CardHeader`
- `CardTitle`
- `CardDescription`
- `CardContent`
- `CardFooter`
- `CardAction`

#### `workspace-metric-card`

职责：

- 统一统计块、阶段摘要块、焦点信息块
- 统一“标题 + 值 + 状态补充 + 图标”的视觉组织

建议底层组合：

- `Card`
- `Badge`
- `Separator`

#### `workspace-empty-state`

职责：

- 统一空态、等待态、筛选为空态
- 统一图标、标题、描述、可选操作按钮的结构

建议底层组合：

- `Empty`
- `EmptyHeader`
- `EmptyMedia`
- `EmptyTitle`
- `EmptyDescription`
- `EmptyContent`
- `Button`

#### `workspace-status`

职责：

- 提供统一状态映射
- 输出 Badge variant、图标、强调边框、辅助文案所需的视图语义

建议底层组合：

- `Badge`

注意：

- 该层以共享映射函数为主，不强制做成单独 React 组件
- 页面不再分散写 `switch(status)` 与颜色 class

#### `workspace-section-title`

职责：

- 统一“主标题 + 副标题 + 辅助动作 + 状态标签”的头部语法
- 解决当前部分页面标题层级混乱的问题

建议底层组合：

- `CardTitle`
- `CardDescription`
- `Badge`
- `Button`

## 9. 页面落地策略

### 9.1 第一阶段覆盖页面

优先改造以下路径：

- `src/components/board/workflow-collaboration-workbench.tsx`
- `src/components/board/workflow-stage-canvas.tsx`
- `src/components/board/workflow-collaboration-stream.tsx`
- `src/components/runs/run-split-view.tsx`
- `src/app/(dashboard)/board/page.tsx`
- `src/app/(dashboard)/workspace/page.tsx`
- `src/app/(dashboard)/runs/[id]/page.tsx`
- `src/app/(dashboard)/workflows/[id]/run/page.tsx`

### 9.2 页面级改造方式

#### `workflow-collaboration-workbench`

- 作为控制台 UI 升级的主入口
- 阶段总览、主画布、协作流统一套入 `workspace-panel`
- 调整主次关系，使阶段切换与当前协作输出更清晰

#### `workflow-stage-canvas`

- 当前顶部统计块改为统一的 `workspace-metric-card`
- 当前阶段协作图区转为标准主画布面板
- 图区标题、摘要、指标块语义统一

#### `workflow-collaboration-stream`

- Step 卡片与 Role 卡片统一面板语法
- 展开/收起头部结构统一
- 空内容时统一走 `workspace-empty-state`
- 去除原始颜色类和 `space-y-*`

#### `run-split-view`

- 统一为双栏工作台语法
- 左侧图区与右侧输出区采用一致的 panel 结构
- 过滤为空、无输出、等待状态统一为空态语法

#### 页面级 `board / workspace / runs/[id] / workflows/[id]/run`

- 用 `workspace-shell` 统一页面外层骨架
- 统一标题区与摘要区的视觉节奏
- 保持业务内容不变，只重构视觉语法与组合关系

## 10. 状态语义设计

### 10.1 业务状态

统一支持：

- `pending`
- `running`
- `completed`
- `failed`

推荐映射：

- `pending`
  - 弱提示
  - `outline` 或等价弱强调
- `running`
  - 主强调
  - 使用语义 token 和统一图标，不直接写原始蓝色类
- `completed`
  - 成功态
  - 使用成功语义，不分散写 `emerald-*`
- `failed`
  - 失败态
  - 使用 `destructive`

### 10.2 交互状态

交互态必须和业务态彻底分开：

- `selected`
- `focused`
- `pinned`
- `hovered`

表现原则：

- 使用 ring、outline、surface emphasis
- 不和业务状态颜色混用
- 不允许“选中”看起来像“运行中”

## 11. 数据流与视图适配

### 11.1 保持不变的部分

- API 协议
- SSE 事件流
- `zustand` store 结构
- 现有业务模型构建函数

包括但不限于：

- `buildWorkflowCollaborationModel`
- `buildWorkflowStageModel`

### 11.2 新增的表现层适配

在业务模型与 UI 组件之间新增轻量视图适配层，职责包括：

- 将业务状态映射为 Badge variant
- 统一图标与辅助文案
- 统一空态 / loading / error 的展示配置
- 为 panel 变体提供明确的展示语义

该层只能做“展示适配”，不能改写业务真相。

## 12. 错误态与空态策略

统一分为四层：

### 12.1 页面级状态

- 整页加载中
- 整页失败
- 无权限
- 页面级无数据

承接组件：

- `workspace-shell`
- `Alert`
- `Skeleton`

### 12.2 面板级状态

- 图区暂无节点
- 输出区暂无内容
- 当前筛选结果为空

承接组件：

- `workspace-panel`
- `workspace-empty-state`

### 12.3 实体级状态

- step 状态
- role 状态

承接方式：

- 统一 `workspace-status` 视图映射

### 12.4 交互级状态

- 当前选中
- 当前焦点
- pinned

承接方式：

- ring / border / emphasis surface

## 13. 代码规范要求

实现时必须遵守以下规则：

- 禁止继续使用 `space-y-*`、`space-x-*`
- 统一改为 `flex flex-col gap-*` 或 `grid gap-*`
- 禁止新增原始颜色类，如 `text-blue-500`、`bg-slate-50`
- 禁止继续手写散装空态与统计块
- 禁止在组件内部手写重复状态映射
- 优先使用 `truncate`
- 等宽高场景使用 `size-*`
- 使用 `cn()` 组织条件类名

## 14. 验证策略

### 14.1 静态验证

- `npm run lint`
- `npm run type-check`
- `npm run format:check`

### 14.2 构建验证

- `npm run build`

### 14.3 冒烟验证

重点回归：

- `board`
- `workspace`
- `runs/[id]`
- `workflows/[id]/run`

重点检查：

- 页面骨架是否统一
- 暗黑模式是否稳定
- 空态 / loading / error 是否一致
- 图区与流区滚动是否正常
- 业务状态与交互状态是否视觉分离

## 15. 实施顺序

建议按以下顺序实现：

1. 增加官方缺失组件：`empty`、`alert`（如实现阶段确实需要）
2. 建立共享状态映射与工作台组合组件
3. 改造 `workflow-collaboration-workbench`
4. 改造 `workflow-stage-canvas`
5. 改造 `workflow-collaboration-stream`
6. 改造 `run-split-view`
7. 套用页面级 `workspace-shell`
8. 统一收尾全链路样式、空态与状态表达

## 16. 决策摘要

本次工作台 UI 重构的核心决策如下：

- 采用工作台控制台式 UI 升级，而不是全站重做
- 统一使用 `shadcn/ui` 官方组件与组合模式
- 优先复用已安装组件，缺失能力优先补官方组件
- 自定义仅存在于业务组合层，不新增野生基础组件
- 保持业务数据流和行为逻辑不变，只重构表现层
- 先覆盖高交互工作台主路径，再视结果扩展到其他页面
