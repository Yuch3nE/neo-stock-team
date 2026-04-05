# Workflow Collector V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 按任务执行。步骤使用 checkbox（`- [ ]`）语法跟踪。

**Goal:** 新增用户可创建的 `Collector` 资源，并允许 Workflow 可选挂载一个 Collector。运行时自动先执行隐藏首节点 `__collector__`，Collector 的 prompt 由系统汇总下游节点需求并叠加用户 guidance prompt；Collector 专属工具会在本次运行中从后续节点工具集中全局剥离。

**Architecture:** 后端新增 `collectors` 资源和 CRUD API，Workflow 模型增加可选 `collector_id`。运行图构建阶段自动注入 `__collector__` 并将其作为所有用户 step 的直接上游。Collector 复用现有 Agent 执行链，但使用独立的 prompt 组装逻辑和工具剥离逻辑。前端新增 Collector 管理页，并在 Workflow 编辑页增加 Collector 挂载选择。

**Tech Stack:** FastAPI, SQLAlchemy async ORM, Alembic, Pydantic v2, LangGraph, LangChain ChatModel, Next.js App Router, React Query, pytest

---

### Task 1: 先补测试，锁定 Collector 资源与 Workflow 挂载行为

**Files:**
- Modify: `tests/test_crud.py`
- Modify: `tests/test_api_tools.py`
- Modify: `tests/test_frontend_routes.py`

- [ ] **Step 1: 为 Collector CRUD 编写后端失败测试**
- [ ] **Step 2: 为 Workflow 的 `collector_id` 挂载与校验编写失败测试**
- [ ] **Step 3: 为前端 Collector 路由与 Workflow 编辑页入口编写源码级失败测试**
- [ ] **Step 4: 运行相关 pytest，确认测试先失败**

### Task 2: 新增 Collector 数据模型、Schema、Repository 与 API

**Files:**
- Create: `src/neo_stock_team/models/collector.py`
- Create: `src/neo_stock_team/repositories/collector.py`
- Create: `src/neo_stock_team/schemas/collector.py`
- Create: `src/neo_stock_team/api/collectors.py`
- Modify: `src/neo_stock_team/models/workflow.py`
- Modify: `src/neo_stock_team/models/run.py`
- Modify: `src/neo_stock_team/models/result.py`
- Modify: `src/neo_stock_team/schemas/workflow.py`
- Modify: `src/neo_stock_team/main.py`
- Modify: `tests/test_crud.py`

- [ ] **Step 1: 定义 Collector ORM 模型与 owner_id 归属字段**
- [ ] **Step 2: 给 Workflow 增加 `collector_id`，给 `step_runs` 增加 `collector_id`**
- [ ] **Step 3: 扩展 `result_docs` 来源类型支持 `collector`**
- [ ] **Step 4: 定义 CollectorCreate / CollectorUpdate / CollectorResponse**
- [ ] **Step 5: 实现 Collector repository 和 CRUD API**
- [ ] **Step 6: 运行后端 CRUD 测试确认通过**

### Task 3: Alembic 与 YAML 配置扩展

**Files:**
- Modify: `alembic/versions/*`（新增迁移脚本）
- Modify: `src/neo_stock_team/schemas/yaml_config.py`
- Modify: `src/neo_stock_team/api/config_io.py`
- Modify: `tests/test_e2e_workflow.py`

- [ ] **Step 1: 编写 `collectors` 表和相关字段迁移**
- [ ] **Step 2: 扩展 YAML schema，支持 `collectors` 与 `workflow.collector_id`**
- [ ] **Step 3: 更新 import/export 逻辑，确保 Workflow 导出时自动包含挂载的 Collector**
- [ ] **Step 4: 运行 YAML 往返测试确认通过**

### Task 4: Collector 运行时与隐藏首节点注入

**Files:**
- Create: `src/neo_stock_team/engine/collector.py`
- Modify: `src/neo_stock_team/engine/graph.py`
- Modify: `src/neo_stock_team/engine/topology.py`
- Modify: `src/neo_stock_team/engine/prompts.py`
- Modify: `src/neo_stock_team/engine/state.py`
- Modify: `src/neo_stock_team/engine/agent.py`
- Modify: `tests/test_e2e_parallel_dag.py`
- Modify: `tests/test_e2e_errors.py`

- [ ] **Step 1: 实现 Collector prompt 组装函数**
- [ ] **Step 2: 构造下游节点画像摘要，不直接拼接完整 `system_prompt`**
- [ ] **Step 3: 在 graph/topology 构建阶段注入 `__collector__`**
- [ ] **Step 4: 将 `__collector__` 追加为所有用户 step 的直接依赖**
- [ ] **Step 5: 复用 Agent 执行器运行 Collector，并把结果写入 `upstream_results[\"__collector__\"]`**
- [ ] **Step 6: 为隐藏首节点执行补齐 step_runs/result_docs 写入**
- [ ] **Step 7: 运行 Workflow 集成测试确认 Collector 在所有用户 step 之前执行**

### Task 5: Collector 专属工具剥离

**Files:**
- Modify: `src/neo_stock_team/tools/registry.py`
- Modify: `src/neo_stock_team/engine/graph.py`
- Modify: `src/neo_stock_team/engine/department.py`
- Modify: `tests/test_api_tools.py`
- Modify: `tests/test_e2e_workflow.py`

- [ ] **Step 1: 统一实现工具精确匹配比较逻辑**
- [ ] **Step 2: 在运行时计算后续节点有效工具集：`declared_tools - exclusive_tool_sources`**
- [ ] **Step 3: 确保 Collector 自己仍然保留这些专属工具**
- [ ] **Step 4: 增加测试覆盖“Collector 用过后，后续节点拿不到同工具”**
- [ ] **Step 5: 运行工具相关测试确认通过**

### Task 6: 前端 Collector 管理页与 Workflow 挂载入口

**Files:**
- Create: `frontend/src/components/collectors/collector-form.tsx`
- Create: `frontend/src/components/collectors/collector-list.tsx`
- Create: `frontend/src/app/(dashboard)/collectors/page.tsx`
- Create: `frontend/src/app/(dashboard)/collectors/new/page.tsx`
- Create: `frontend/src/app/(dashboard)/collectors/[id]/edit/page.tsx`
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/hooks/use-workflows.ts`
- Modify: `frontend/src/hooks/use-agents.ts`
- Modify: `frontend/src/components/workflows/step-editor-panel.tsx`
- Modify: `frontend/src/components/workflows/workflow-form.tsx`
- Modify: `tests/test_frontend_routes.py`

- [ ] **Step 1: 新增 Collector 类型定义与 CRUD hooks**
- [ ] **Step 2: 实现 Collector 列表与编辑表单**
- [ ] **Step 3: 在 Workflow 表单中增加 Collector 下拉选择**
- [ ] **Step 4: 挂载 Collector 时，在 Workflow 编辑视图中展示只读系统首节点提示**
- [ ] **Step 5: 运行前端源码级测试确认通过**

### Task 7: 全量验证与提交

**Files:**
- Modify: `README.md`（仅在必要时补充 Collector 能力说明）
- Modify: `docs/design.md`
- Modify: `docs/dev-plan.md`
- Modify: `docs/tech-stack.md`

- [ ] **Step 1: 运行 Collector 相关 pytest**
- [ ] **Step 2: 运行前端相关检查**
- [ ] **Step 3: 检查 git diff 只包含本次 Collector V1 变更**
- [ ] **Step 4: 提交 commit**
