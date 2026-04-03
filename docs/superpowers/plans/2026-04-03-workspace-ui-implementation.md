# Workspace UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 基于 shadcn 官方组件与组合模式，统一工作台主路径的布局、状态、空态与面板语法。

**Architecture:** 先补齐官方缺失组件与共享工作台组合层，再把 `board`、`workspace`、`runs/[id]`、`workflows/[id]/run` 的高交互页面逐步迁移到统一语法。业务数据流、SSE、store 与现有建模函数保持不变，新增逻辑只位于展示适配层。

**Tech Stack:** Next.js 16、React 19、TypeScript、Tailwind CSS v4、shadcn/ui(base-nova/base)、sonner

---

### Task 1: 补齐官方 shadcn 组件

**Files:**
- Create: `frontend/src/components/ui/alert.tsx`
- Create: `frontend/src/components/ui/empty.tsx`
- Modify: `frontend/components.json`

- [ ] **Step 1: 写验证用例，确认组件当前不存在**

```bash
cd /data/lyc/development/neo_stock_team/frontend
test -f src/components/ui/empty.tsx && exit 1 || exit 0
```

Expected: exit code `0`

- [ ] **Step 2: 通过 shadcn CLI 添加官方组件**

```bash
cd /data/lyc/development/neo_stock_team/frontend
NPM_CONFIG_CACHE=/tmp/npm-cache npx shadcn@latest add alert empty
```

Expected: CLI 创建 `src/components/ui/alert.tsx` 和 `src/components/ui/empty.tsx`

- [ ] **Step 3: 检查导入和组件结构**

```bash
cd /data/lyc/development/neo_stock_team/frontend
sed -n '1,240p' src/components/ui/alert.tsx
sed -n '1,260p' src/components/ui/empty.tsx
```

Expected: 组件使用项目 alias `@/`，结构符合 shadcn base 组件约定

- [ ] **Step 4: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add frontend/src/components/ui/alert.tsx frontend/src/components/ui/empty.tsx
git commit -m "feat(frontend): 增加工作台所需 shadcn 组件"
```

### Task 2: 建立工作台共享组合层与状态映射

**Files:**
- Create: `frontend/src/components/workspace/workspace-shell.tsx`
- Create: `frontend/src/components/workspace/workspace-panel.tsx`
- Create: `frontend/src/components/workspace/workspace-metric-card.tsx`
- Create: `frontend/src/components/workspace/workspace-empty-state.tsx`
- Create: `frontend/src/components/workspace/workspace-section-title.tsx`
- Create: `frontend/src/lib/workspace-status.ts`
- Test: `frontend/src/lib/workspace-status.ts`

- [ ] **Step 1: 先写最小 failing regression 命令，确认共享层文件不存在**

```bash
cd /data/lyc/development/neo_stock_team/frontend
test -f src/lib/workspace-status.ts && exit 1 || exit 0
```

Expected: exit code `0`

- [ ] **Step 2: 实现共享状态映射**

```ts
export type WorkspaceStatus = "pending" | "running" | "completed" | "failed";

export function getWorkspaceStatusMeta(status: string) {
  // 返回 label、badgeVariant、tone、isEmphasized
}
```

- [ ] **Step 3: 实现工作台组合组件**

```tsx
<WorkspacePanel
  title="实时协作工作台"
  description="左侧查看 Workflow 协作舞台，右侧查看按角色分段的输出流。"
>
  {children}
</WorkspacePanel>
```

- [ ] **Step 4: 运行类型检查验证共享层可编译**

```bash
cd /data/lyc/development/neo_stock_team/frontend
npm run type-check
```

Expected: 通过，未引入新的类型错误

- [ ] **Step 5: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add frontend/src/components/workspace frontend/src/lib/workspace-status.ts
git commit -m "feat(frontend): 抽取工作台共享组合层"
```

### Task 3: 改造工作台核心组件

**Files:**
- Modify: `frontend/src/components/board/workflow-stage-overview.tsx`
- Modify: `frontend/src/components/board/workflow-stage-canvas.tsx`
- Modify: `frontend/src/components/board/workflow-collaboration-stream.tsx`
- Modify: `frontend/src/components/board/workflow-collaboration-workbench.tsx`
- Modify: `frontend/src/components/runs/streaming-panel.tsx`
- Modify: `frontend/src/components/runs/run-split-view.tsx`

- [ ] **Step 1: 写最小 failing search，确认存在待替换的非规范样式**

```bash
cd /data/lyc/development/neo_stock_team/frontend
rg -n "space-y-|text-blue-500|bg-slate-|border-dashed" src/components/board src/components/runs
```

Expected: 能搜索到现存违规样式

- [ ] **Step 2: 将组件迁移到共享工作台组合层**

```tsx
<WorkspaceEmptyState
  icon={CircleDashed}
  title="暂无可展示的协作步骤"
  description="等待当前 Workflow 进入可视化阶段。"
/>
```

- [ ] **Step 3: 统一状态 Badge、空态和标题结构**

```tsx
const statusMeta = getWorkspaceStatusMeta(step.status)

<Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
```

- [ ] **Step 4: 再跑搜索验证违规样式已经收敛**

```bash
cd /data/lyc/development/neo_stock_team/frontend
rg -n "space-y-|text-blue-500|bg-slate-" src/components/board src/components/runs
```

Expected: 目标文件不再命中这些模式

- [ ] **Step 5: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add frontend/src/components/board frontend/src/components/runs
git commit -m "refactor(frontend): 统一工作台核心组件语法"
```

### Task 4: 改造页面级工作台骨架

**Files:**
- Modify: `frontend/src/app/(dashboard)/board/page.tsx`
- Modify: `frontend/src/app/(dashboard)/workspace/page.tsx`
- Modify: `frontend/src/app/(dashboard)/runs/[id]/page.tsx`
- Modify: `frontend/src/app/(dashboard)/workflows/[id]/run/page.tsx`

- [ ] **Step 1: 写最小 failing search，确认页面层仍有旧布局语法**

```bash
cd /data/lyc/development/neo_stock_team/frontend
rg -n "space-y-|bg-slate-|text-blue-500|text-green-500|text-red-500|text-yellow-500" src/app/'(dashboard)'
```

Expected: 能定位到待迁移页面

- [ ] **Step 2: 页面改为统一 `workspace-shell` + `workspace-panel`**

```tsx
<WorkspaceShell
  badge="工作台型"
  title="看板"
  description="选择 Workflow，直接从这里发起运行，实时查看阶段进度、协作舞台和角色输出。"
>
  {content}
</WorkspaceShell>
```

- [ ] **Step 3: 用官方 `Empty` / `Alert` / `Skeleton` 承接空态和错误态**

```tsx
<WorkspaceEmptyState
  icon={Play}
  title="点击启动工作流"
  description="执行开始后，这里会显示实时输出流。"
/>
```

- [ ] **Step 4: 再跑搜索验证页面层主要违规模式已移除**

```bash
cd /data/lyc/development/neo_stock_team/frontend
rg -n "space-y-|bg-slate-|text-blue-500|text-green-500|text-red-500|text-yellow-500" src/app/'(dashboard)'
```

Expected: 目标页面中的违规模式显著收敛或清零

- [ ] **Step 5: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add frontend/src/app/'(dashboard)'
git commit -m "refactor(frontend): 重构工作台页面骨架"
```

### Task 5: 全量验证与收尾

**Files:**
- Modify: `frontend/src/app/globals.css`（仅在 token 或全局节奏确有必要时）
- Modify: `docs/superpowers/plans/2026-04-03-workspace-ui-implementation.md`

- [ ] **Step 1: 运行 lint**

```bash
cd /data/lyc/development/neo_stock_team/frontend
npm run lint
```

Expected: exit code `0`

- [ ] **Step 2: 运行 type-check**

```bash
cd /data/lyc/development/neo_stock_team/frontend
npm run type-check
```

Expected: exit code `0`

- [ ] **Step 3: 运行格式检查**

```bash
cd /data/lyc/development/neo_stock_team/frontend
npm run format:check
```

Expected: exit code `0`

- [ ] **Step 4: 运行构建**

```bash
cd /data/lyc/development/neo_stock_team/frontend
npm run build
```

Expected: build 成功

- [ ] **Step 5: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add frontend docs/superpowers/plans/2026-04-03-workspace-ui-implementation.md
git commit -m "feat(frontend): 完成工作台 UI 重构"
```
