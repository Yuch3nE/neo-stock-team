from __future__ import annotations

import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_agents_module_passes_pyright() -> None:
    result = subprocess.run(
        ["pyright", "src/neo_stock_team/api/agents.py"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stdout + result.stderr
