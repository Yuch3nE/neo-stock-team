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


def test_board_page_exists_and_uses_live_workspace_components() -> None:
    board_page = Path("frontend/src/app/(dashboard)/board/page.tsx")

    assert board_page.exists()

    source = board_page.read_text(encoding="utf-8")

    assert "看板" in source
    assert "RunSplitView" in source
