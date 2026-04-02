from pathlib import Path


def test_root_page_does_not_redirect_to_itself() -> None:
    frontend_root_page = Path("frontend/src/app/page.tsx")
    source = frontend_root_page.read_text(encoding="utf-8")

    assert 'redirect("/")' not in source
