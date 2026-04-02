from pathlib import Path


def test_root_page_does_not_redirect_to_itself() -> None:
    frontend_root_page = Path("frontend/src/app/(dashboard)/page.tsx")
    source = frontend_root_page.read_text(encoding="utf-8")

    assert 'redirect("/")' not in source


def test_sidebar_contains_board_menu_entry() -> None:
    sidebar = Path("frontend/src/components/layout/sidebar.tsx")
    source = sidebar.read_text(encoding="utf-8")

    assert 'href: "/board"' in source
    assert 'label: "看板"' in source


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
    assert "selectedStepId={pinnedStepId ?? runningStepId ?? null}" in source
    assert "selectedStepId={pinnedStepId}" in source
