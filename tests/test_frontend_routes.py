from pathlib import Path


def test_root_page_does_not_redirect_to_itself() -> None:
    frontend_root_page = Path("frontend/src/app/(dashboard)/page.tsx")
    source = frontend_root_page.read_text(encoding="utf-8")

    assert 'redirect("/")' not in source


def test_sidebar_contains_board_menu_entry() -> None:
    sidebar = Path("frontend/src/components/layout/sidebar.tsx")
    source = sidebar.read_text(encoding="utf-8")

    assert 'href: "/board"' in source
    assert 'label: "实时看板"' in source


def test_sidebar_contains_collectors_menu_entry() -> None:
    sidebar = Path("frontend/src/components/layout/sidebar.tsx")
    source = sidebar.read_text(encoding="utf-8")

    assert 'href: "/collectors"' in source
    assert 'label: "Collectors"' in source


def test_collector_pages_exist() -> None:
    list_page = Path("frontend/src/app/(dashboard)/collectors/page.tsx")
    new_page = Path("frontend/src/app/(dashboard)/collectors/new/page.tsx")
    edit_page = Path("frontend/src/app/(dashboard)/collectors/[id]/edit/page.tsx")
    form = Path("frontend/src/components/collectors/collector-form.tsx")
    listing = Path("frontend/src/components/collectors/collector-list.tsx")

    assert list_page.exists()
    assert new_page.exists()
    assert edit_page.exists()
    assert form.exists()
    assert listing.exists()


def test_workflow_form_supports_collector_selection() -> None:
    workflow_form = Path("frontend/src/components/workflows/workflow-form.tsx")
    source = workflow_form.read_text(encoding="utf-8")

    assert "collectorId" in source
    assert "选择 Collector" in source
    assert "collectorAttached={Boolean(collectorId)}" in source


def test_board_page_exists_and_uses_collaboration_workbench() -> None:
    board_page = Path("frontend/src/app/(dashboard)/board/page.tsx")
    graph_component = Path("frontend/src/components/board/workflow-collaboration-graph.tsx")
    workbench_component = Path("frontend/src/components/board/workflow-collaboration-workbench.tsx")
    stream_component = Path("frontend/src/components/board/workflow-collaboration-stream.tsx")

    assert board_page.exists()
    assert graph_component.exists()
    assert workbench_component.exists()
    assert stream_component.exists()

    source = board_page.read_text(encoding="utf-8")

    assert "看板" in source
    assert "WorkflowCollaborationWorkbench" in source
    assert "RunSplitView" not in source
    assert "BoardSummaryCards" not in source
    assert "BoardRecentRuns" not in source


def test_board_workbench_defaults_stream_to_all_steps_until_user_selects() -> None:
    workbench = Path("frontend/src/components/board/workflow-collaboration-workbench.tsx")
    source = workbench.read_text(encoding="utf-8")

    assert "const [pinnedStepId, setPinnedStepId]" in source
    assert "const [selectedStageId, setSelectedStageId]" in source
    assert "selectedStepId={activeStepId ?? runningStepId ?? null}" in source
    assert "selectedStepId={pinnedStepId}" in source


def test_workflow_collaboration_model_consumes_preview_fields() -> None:
    model = Path("frontend/src/lib/workflow-collaboration.ts")
    source = model.read_text(encoding="utf-8")

    assert 'event_type === "agent.llm_end" || event_type === "agent.completed"' in source
    assert 'typeof data.output_preview === "string"' in source
    assert 'typeof data.final_result_preview === "string"' in source


def test_workflow_collaboration_stream_uses_status_aware_empty_messages() -> None:
    stream = Path("frontend/src/components/board/workflow-collaboration-stream.tsx")
    source = stream.read_text(encoding="utf-8")

    assert "该角色已完成，但未产生可展示的文本输出" in source
    assert "该角色执行失败，未生成可展示的文本输出" in source


def test_workflow_collaboration_stream_collapses_role_sections_by_default() -> None:
    stream = Path("frontend/src/components/board/workflow-collaboration-stream.tsx")
    source = stream.read_text(encoding="utf-8")

    assert 'const [collapsed, setCollapsed] = useState(true)' in source
    assert 'aria-expanded={!collapsed}' in source
    assert 'collapsed ? "展开输出" : "收起输出"' in source


def test_workflow_collaboration_stream_highlights_streaming_roles_and_shows_collapsed_preview() -> None:
    stream = Path("frontend/src/components/board/workflow-collaboration-stream.tsx")
    source = stream.read_text(encoding="utf-8")

    assert "function getCollapsedPreview" in source
    assert 'role.isStreaming && "border-primary/50 bg-primary/5 shadow-[0_0_0_1px_rgba(59,130,246,0.25)]"' in source
    assert "{getCollapsedPreview(role)}" in source


def test_use_sse_resets_last_seq_for_new_run_and_refreshes_terminal_queries() -> None:
    hook = Path("frontend/src/hooks/use-sse.ts")
    source = hook.read_text(encoding="utf-8")

    assert "const previousRunIdRef = useRef<string | null>(null)" in source
    assert "if (previousRunIdRef.current !== runId)" in source
    assert "lastSeqRef.current = 0" in source
    assert 'qc.invalidateQueries({ queryKey: ["runs", runId] })' in source
    assert 'qc.invalidateQueries({ queryKey: ["runs", runId, "steps"] })' in source
    assert 'qc.invalidateQueries({ queryKey: ["runs", runId, "docs"] })' in source


def test_board_page_prefers_live_run_status_over_stale_run_detail() -> None:
    board_page = Path("frontend/src/app/(dashboard)/board/page.tsx")
    source = board_page.read_text(encoding="utf-8")

    assert "const liveRunStatus = useRunStore((s) => s.runStatus);" in source
    assert "status={liveRunStatus ?? runDetail?.status ?? null}" in source


def test_workflow_collaboration_model_maps_auto_departments_for_agent_steps() -> None:
    model = Path("frontend/src/lib/workflow-collaboration.ts")
    source = model.read_text(encoding="utf-8")

    assert 'departmentToStepId.set(`__auto_dept_${step.agent}`, step.id)' in source


def test_board_workbench_uses_stage_model_and_stage_components() -> None:
    workbench = Path("frontend/src/components/board/workflow-collaboration-workbench.tsx")
    stage_model = Path("frontend/src/lib/workflow-stage-model.ts")
    stage_overview = Path("frontend/src/components/board/workflow-stage-overview.tsx")
    stage_canvas = Path("frontend/src/components/board/workflow-stage-canvas.tsx")

    assert stage_model.exists()
    assert stage_overview.exists()
    assert stage_canvas.exists()

    source = workbench.read_text(encoding="utf-8")

    assert "buildWorkflowStageModel" in source
    assert "WorkflowStageOverview" in source
    assert "WorkflowStageCanvas" in source


def test_board_workbench_filters_graph_and_stream_by_active_stage() -> None:
    workbench = Path("frontend/src/components/board/workflow-collaboration-workbench.tsx")
    source = workbench.read_text(encoding="utf-8")

    assert "const activeStage =" in source
    assert "const activeStageModel =" in source
    assert "visibleStepIds={activeStage?.stepIds ?? null}" in source


def test_agent_edit_page_uses_guidance_copilot_workspace() -> None:
    edit_page = Path("frontend/src/app/(dashboard)/agents/[id]/edit/page.tsx")
    workspace_component = Path("frontend/src/components/agents/agent-editor-workspace.tsx")
    source = edit_page.read_text(encoding="utf-8")

    assert workspace_component.exists()
    assert "AgentEditorWorkspace" in source


def test_agent_new_page_uses_guidance_copilot_workspace() -> None:
    new_page = Path("frontend/src/app/(dashboard)/agents/new/page.tsx")
    source = new_page.read_text(encoding="utf-8")

    assert "AgentEditorWorkspace" in source


def test_agent_editor_workspace_only_hydrates_drafts_when_agent_id_changes() -> None:
    workspace = Path("frontend/src/components/agents/agent-editor-workspace.tsx")
    source = workspace.read_text(encoding="utf-8")

    assert "const hydratedAgentIdRef = useRef<string | null>(null)" in source
    assert "if (initial?.id && hydratedAgentIdRef.current === initial.id)" in source
    assert "hydratedAgentIdRef.current = initial?.id ?? null" in source


def test_agent_form_supports_controlled_guidance_prompt() -> None:
    form = Path("frontend/src/components/agents/agent-form.tsx")
    source = form.read_text(encoding="utf-8")

    assert "guidancePromptValue" in source
    assert "onGuidancePromptChange" in source
    assert "onContextChange" in source


def test_agent_guidance_copilot_component_supports_model_picker_and_draft_apply() -> None:
    component = Path("frontend/src/components/agents/agent-guidance-copilot.tsx")
    source = component.read_text(encoding="utf-8")

    assert "Copilot" in source
    assert "Model" in source
    assert "Compose" in source
    assert "Draft" in source
    assert 'const [draftExpanded, setDraftExpanded] = useState(false)' in source
    assert "Apply" in source
    assert "copilot.isStreaming" in source
    assert "animate-pulse" in source
    assert "scrollAreaRef" in source
    assert '[data-slot="scroll-area-viewport"]' in source
    assert "viewport.scrollTo({ top: viewport.scrollHeight" in source
    assert "renderDraftDiffSegments" in source
    assert "line-through" in source
    assert "backdrop-blur-xl" in source
    assert "font-mono" in source
    assert "通过多轮对话生成和优化 Agent 的工作指导。" not in source
    assert "仅用于生成工作指导，不影响 Agent 运行模型" not in source
    assert "当前上下文会实时读取左侧编辑内容" not in source
    assert "候选草稿" not in source


def test_guidance_copilot_uses_stream_endpoint() -> None:
    hook = Path("frontend/src/hooks/use-agents.ts")
    sse_client = Path("frontend/src/lib/sse-client.ts")
    backend_route = Path("src/neo_stock_team/api/agents.py")
    source = hook.read_text(encoding="utf-8")
    sse_source = sse_client.read_text(encoding="utf-8")
    backend_source = backend_route.read_text(encoding="utf-8")

    assert "useAgentGuidanceCopilot" in source
    assert "streamGuidanceCopilot" in source
    assert '"/api/agents/guidance-copilot/stream"' in sse_source
    assert '"/guidance-copilot/respond"' not in source
    assert '"/guidance-copilot/respond"' not in backend_source


def test_guidance_copilot_sse_refreshes_access_token_before_retry() -> None:
    sse_client = Path("frontend/src/lib/sse-client.ts")
    source = sse_client.read_text(encoding="utf-8")

    assert "refreshAccessToken" in source
    assert "setAccessToken" in source
    assert "logout()" in source
    assert "if (response.status !== 401)" in source
    assert 'credentials: "include"' not in source


def test_guidance_copilot_hook_aborts_previous_stream_and_cleans_up_on_unmount() -> None:
    hook = Path("frontend/src/hooks/use-agents.ts")
    source = hook.read_text(encoding="utf-8")

    assert "const controllerRef = useRef<AbortController | null>(null)" in source
    assert "controllerRef.current?.abort()" in source
    assert "signal: controller.signal" in source
    assert "useEffect(() => () => controllerRef.current?.abort(), [])" in source
    assert "if (isAbortError(err))" in source


def test_guidance_copilot_memoizes_draft_diff_segments() -> None:
    component = Path("frontend/src/components/agents/agent-guidance-copilot.tsx")
    source = component.read_text(encoding="utf-8")

    assert "useMemo" in source
    assert "const draftDiffSegments = useMemo(" in source
    assert "[currentGuidancePrompt, candidateDraft]" in source
    assert "const hasDiff = useMemo(" in source


def test_mcp_server_form_places_test_and_debug_panel_on_right_side() -> None:
    form = Path("frontend/src/components/mcp-servers/mcp-server-form.tsx")
    source = form.read_text(encoding="utf-8")

    assert 'xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.95fr)]' in source
    assert 'xl:col-start-2 xl:row-span-3' in source
    assert 'xl:sticky xl:top-8' in source
    assert "测试与工具调试" in source


def test_mcp_server_form_wraps_and_scrolls_tool_debug_result() -> None:
    form = Path("frontend/src/components/mcp-servers/mcp-server-form.tsx")
    source = form.read_text(encoding="utf-8")

    assert "max-h-80 overflow-auto rounded-md border bg-background" in source
    assert "whitespace-pre-wrap break-all p-3 text-xs" in source


def test_mcp_server_form_builds_parameter_form_from_input_schema() -> None:
    form = Path("frontend/src/components/mcp-servers/mcp-server-form.tsx")
    source = form.read_text(encoding="utf-8")

    assert "const schemaFields = useMemo(" in source
    assert "function buildInvokeArgsFromFields(" in source
    assert "schemaFields.length > 0 ? (" in source
    assert "根据工具定义自动生成参数表单" in source


def test_mcp_server_form_shows_discovered_tools_as_expandable_list() -> None:
    form = Path("frontend/src/components/mcp-servers/mcp-server-form.tsx")
    source = form.read_text(encoding="utf-8")

    assert "max-h-72 overflow-auto rounded-md border" in source
    assert 'aria-expanded={selectedToolName === tool.name}' in source
    assert 'selectedToolName === tool.name ? "收起介绍" : "展开介绍"' in source


def test_mcp_server_form_uses_brief_tool_description_in_list_item() -> None:
    form = Path("frontend/src/components/mcp-servers/mcp-server-form.tsx")
    source = form.read_text(encoding="utf-8")

    assert "function getBriefToolDescription(" in source
    assert "暂无工具介绍" in source
    assert "truncate text-xs text-muted-foreground" in source


def test_mcp_server_test_dialog_uses_bounded_expandable_tool_list() -> None:
    dialog = Path("frontend/src/components/mcp-servers/mcp-server-test-dialog.tsx")
    source = dialog.read_text(encoding="utf-8")

    assert "max-h-[85vh] overflow-hidden sm:max-w-xl" in source
    assert "overflow-x-hidden overflow-y-auto py-4" in source
    assert "max-h-72 overflow-x-hidden overflow-y-auto rounded-md border" in source
    assert 'aria-expanded={expandedToolName === tool.name}' in source
    assert 'expandedToolName === tool.name ? "收起介绍" : "展开介绍"' in source
    assert 'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3' in source


def test_sidebar_uses_grouped_user_facing_navigation() -> None:
    sidebar = Path("frontend/src/components/layout/sidebar.tsx")
    source = sidebar.read_text(encoding="utf-8")

    assert "工作台" in source
    assert "配置中心" in source
    assert "总览" in source
    assert "实时看板" in source
    assert "工作空间" in source
    assert "助手" in source
    assert "协作小组" in source
    assert "流程" in source
    assert "模型" in source
    assert "工具服务" in source
    assert "API 工具" in source
    assert "查看资源概览与最近动态" in source
    assert "配置助手、流程和可用工具" in source


def test_dashboard_pages_use_user_facing_copy() -> None:
    overview_page = Path("frontend/src/app/(dashboard)/page.tsx").read_text(encoding="utf-8")
    board_page = Path("frontend/src/app/(dashboard)/board/page.tsx").read_text(encoding="utf-8")
    workspace_page = Path("frontend/src/app/(dashboard)/workspace/page.tsx").read_text(encoding="utf-8")
    agents_page = Path("frontend/src/app/(dashboard)/agents/page.tsx").read_text(encoding="utf-8")
    departments_page = Path("frontend/src/app/(dashboard)/departments/page.tsx").read_text(encoding="utf-8")
    workflows_page = Path("frontend/src/app/(dashboard)/workflows/page.tsx").read_text(encoding="utf-8")
    models_page = Path("frontend/src/app/(dashboard)/models/page.tsx").read_text(encoding="utf-8")
    mcp_page = Path("frontend/src/app/(dashboard)/mcp-servers/page.tsx").read_text(encoding="utf-8")
    api_tools_page = Path("frontend/src/app/(dashboard)/api-tools/page.tsx").read_text(encoding="utf-8")
    runs_page = Path("frontend/src/app/(dashboard)/runs/page.tsx").read_text(encoding="utf-8")

    assert "总览" in overview_page
    assert 'title="实时看板"' in board_page
    assert "选择流程" in board_page
    assert "启动流程" in board_page
    assert "工作空间" in workspace_page
    assert "选择流程" in workspace_page
    assert "新建助手" in agents_page
    assert "协作小组" in departments_page
    assert "新建协作小组" in departments_page
    assert "流程" in workflows_page
    assert "新建流程" in workflows_page
    assert "模型" in models_page
    assert "新建模型" in models_page
    assert "工具服务" in mcp_page
    assert "新建工具服务" in mcp_page
    assert "API 工具" in api_tools_page
    assert "新建 API 工具" in api_tools_page
    assert "运行历史" in runs_page


def test_resource_lists_use_user_facing_empty_states() -> None:
    quick_stats = Path("frontend/src/components/layout/quick-stats.tsx").read_text(encoding="utf-8")
    agent_list = Path("frontend/src/components/agents/agent-list.tsx").read_text(encoding="utf-8")
    department_list = Path("frontend/src/components/departments/department-list.tsx").read_text(encoding="utf-8")
    workflow_list = Path("frontend/src/components/workflows/workflow-list.tsx").read_text(encoding="utf-8")
    model_list = Path("frontend/src/components/models/model-list.tsx").read_text(encoding="utf-8")
    mcp_list = Path("frontend/src/components/mcp-servers/mcp-server-list.tsx").read_text(encoding="utf-8")
    api_tool_list = Path("frontend/src/components/api-tools/api-tool-list.tsx").read_text(encoding="utf-8")
    runs_list = Path("frontend/src/components/runs/run-history-list.tsx").read_text(encoding="utf-8")

    assert 'label: "助手"' in quick_stats
    assert 'label: "协作小组"' in quick_stats
    assert 'label: "流程"' in quick_stats
    assert "暂无助手" in agent_list
    assert "暂无协作小组" in department_list
    assert "暂无流程" in workflow_list
    assert "暂无模型" in model_list
    assert "暂无工具服务" in mcp_list
    assert "暂无 API 工具" in api_tool_list
    assert "还没有运行记录" in runs_list


def test_next_config_turbopack_and_transpile() -> None:
    """验证 Turbopack 根目录固定及 ESM 包的 transpilePackages 配置。"""
    next_config = Path("frontend/next.config.ts").read_text(encoding="utf-8")

    assert 'transpilePackages: ["@lobehub/icons", "@lobehub/ui"]' in next_config
    assert "turbopack:" in next_config
    assert "root: __dirname" in next_config


def test_model_provider_badge_maps_provider_icons() -> None:
    package_json = Path("frontend/package.json").read_text(encoding="utf-8")
    provider_badge = Path("frontend/src/components/models/provider-badge.tsx").read_text(encoding="utf-8")
    model_list = Path("frontend/src/components/models/model-list.tsx").read_text(encoding="utf-8")
    model_form = Path("frontend/src/components/models/model-form.tsx").read_text(encoding="utf-8")

    assert '"@lobehub/icons"' in package_json
    assert 'from "@lobehub/icons"' in provider_badge
    assert "OpenAI," in provider_badge
    assert "Anthropic," in provider_badge
    assert "DeepSeek," in provider_badge
    assert "Gemini," in provider_badge
    assert "Qwen," in provider_badge
    assert "LlmApi," in provider_badge
    assert "openai:" in provider_badge
    assert "anthropic:" in provider_badge
    assert "deepseek:" in provider_badge
    assert "dashscope:" in provider_badge
    assert "gemini:" in provider_badge
    assert "litellm:" in provider_badge
    assert "openai_compatible:" in provider_badge
    assert "ProviderBadge" in model_list
    assert "getProviderMeta" in model_form


def test_api_tools_route_stack_exists() -> None:
    hooks = Path("frontend/src/hooks/use-api-tools.ts")
    list_component = Path("frontend/src/components/api-tools/api-tool-list.tsx")
    form_component = Path("frontend/src/components/api-tools/api-tool-form.tsx")
    test_dialog = Path("frontend/src/components/api-tools/api-tool-test-dialog.tsx")
    list_page = Path("frontend/src/app/(dashboard)/api-tools/page.tsx")
    new_page = Path("frontend/src/app/(dashboard)/api-tools/new/page.tsx")
    edit_page = Path("frontend/src/app/(dashboard)/api-tools/[id]/edit/page.tsx")

    assert hooks.exists()
    assert list_component.exists()
    assert form_component.exists()
    assert test_dialog.exists()
    assert list_page.exists()
    assert new_page.exists()
    assert edit_page.exists()


def test_api_tool_form_uses_product_sections_and_hides_raw_engineer_fields() -> None:
    form = Path("frontend/src/components/api-tools/api-tool-form.tsx").read_text(encoding="utf-8")

    assert "工具信息" in form
    assert "输入参数" in form
    assert "返回结果" in form
    assert "高级配置" in form
    assert "服务地址" in form
    assert "接口路径" in form
    assert "请求方式" in form
    assert "提交格式" in form
    assert "创建后立即启用" in form
    assert "body_template" not in form
    assert "params_schema" not in form
    assert "response_extract" not in form


def test_api_tool_test_dialog_contains_request_response_debug_regions() -> None:
    dialog = Path("frontend/src/components/api-tools/api-tool-test-dialog.tsx").read_text(encoding="utf-8")

    assert "请求预览" in dialog
    assert "响应结果" in dialog
    assert "请求地址" in dialog
    assert "请求头" in dialog
    assert "查询参数" in dialog
    assert "请求体" in dialog
    assert "原始响应" in dialog
    assert "最终结果" in dialog
    assert "request_url" not in dialog
    assert "response_extracted" not in dialog


def test_api_tool_form_supports_draft_validation_and_field_level_errors() -> None:
    form = Path("frontend/src/components/api-tools/api-tool-form.tsx").read_text(encoding="utf-8")
    hook = Path("frontend/src/hooks/use-api-tools.ts").read_text(encoding="utf-8")

    assert "保存前测试" in form
    assert "接口验证" in form
    assert "创建导航" not in form
    assert "按顺序完成 4 个步骤" not in form
    assert "FieldError" in form
    assert "aria-invalid" in form
    assert "inputParamErrors" in form
    assert "outputParamErrors" in form
    assert "exampleErrors" in form
    assert "useTestDraftAPITool" in hook
    assert '"/api/api-tools/test-draft"' in hook


def test_api_tool_list_uses_product_friendly_summary_and_actions() -> None:
    listing = Path("frontend/src/components/api-tools/api-tool-list.tsx").read_text(encoding="utf-8")

    assert "工具说明" in listing
    assert "测试工具" in listing
    assert "编辑设置" in listing
    assert "删除工具" in listing
    assert "最后一次验证" in listing
    assert "TableHead>URL</TableHead>" not in listing


def test_agent_form_supports_api_tool_selection() -> None:
    form = Path("frontend/src/components/agents/agent-form.tsx").read_text(encoding="utf-8")

    assert "useAPITools" in form
    assert 'type: "api"' in form
    assert "API 工具" in form
