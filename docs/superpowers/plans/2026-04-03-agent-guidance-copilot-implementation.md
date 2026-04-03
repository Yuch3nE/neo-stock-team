# Agent Guidance Copilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Agent 编辑页新增右侧固定 Guidance Copilot，通过多轮对话生成候选 `guidance_prompt` 并支持手动回填。

**Architecture:** 后端在 `api/agents.py` 下新增专用 Copilot 接口，复用已存在的 `llm_config` 解析与 `ChatModel` 调用能力；前端保持 `AgentForm` 负责左侧表单，编辑页新增右侧 Copilot 组件与本地临时会话状态。第一版采用普通 `POST -> JSON`，不做流式和会话持久化。

**Tech Stack:** FastAPI, Pydantic, SQLAlchemy async session, LangChain ChatModel, Next.js, React Query, Zustand-free local state, pytest

---

### Task 1: 补测试锁定 API 与页面入口

**Files:**
- Modify: `tests/test_crud.py`
- Modify: `tests/test_frontend_routes.py`

- [ ] **Step 1: 写后端失败测试**
- [ ] **Step 2: 运行后端测试确认失败**
- [ ] **Step 3: 写前端源码级失败测试**
- [ ] **Step 4: 运行前端测试确认失败**

### Task 2: 后端 Guidance Copilot 接口

**Files:**
- Modify: `src/neo_stock_team/schemas/agent.py`
- Modify: `src/neo_stock_team/api/agents.py`
- Modify: `src/neo_stock_team/engine/llm.py`
- Modify: `tests/test_crud.py`

- [ ] **Step 1: 增加 Copilot 请求/响应 schema**
- [ ] **Step 2: 增加 prompt 组装与 LLM 调用函数**
- [ ] **Step 3: 暴露 `/api/agents/guidance-copilot/respond`**
- [ ] **Step 4: 运行后端测试确认通过**

### Task 3: 前端 Copilot hook 与类型

**Files:**
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/hooks/use-agents.ts`
- Modify: `tests/test_frontend_routes.py`

- [ ] **Step 1: 增加 Guidance Copilot 类型**
- [ ] **Step 2: 新增 Copilot mutation hook**
- [ ] **Step 3: 运行前端源码级测试确认通过**

### Task 4: 编辑页右侧固定聊天栏

**Files:**
- Create: `frontend/src/components/agents/agent-guidance-copilot.tsx`
- Modify: `frontend/src/components/agents/agent-form.tsx`
- Modify: `frontend/src/app/(dashboard)/agents/[id]/edit/page.tsx`
- Modify: `tests/test_frontend_routes.py`

- [ ] **Step 1: 让 `AgentForm` 支持受控 guidance_prompt**
- [ ] **Step 2: 新增右侧 Copilot 组件**
- [ ] **Step 3: 编辑页改为左右布局并接入草稿回填**
- [ ] **Step 4: 运行前端检查确认通过**

### Task 5: 全量验证与提交

**Files:**
- Modify: `README.md`（仅在实现细节与文档有必要同步时）

- [ ] **Step 1: 运行后端相关 pytest**
- [ ] **Step 2: 运行前端 lint / type-check / build**
- [ ] **Step 3: 检查 git diff 只包含本次功能**
- [ ] **Step 4: 提交 commit**
