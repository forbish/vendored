import json
import re
import subprocess
import sys
from pathlib import Path


def test_pages_build_is_standalone(tmp_path: Path) -> None:
    builder = Path(__file__).resolve().parents[1] / "tools" / "build-pages.py"
    subprocess.run([sys.executable, str(builder), str(tmp_path)], check=True)

    assert [path.name for path in tmp_path.iterdir()] == ["index.html"]
    html = (tmp_path / "index.html").read_text(encoding="utf-8")
    templates = re.search(r'<script type="application/json" id="wizard-templates">(.*?)</script>', html)
    assert templates is not None
    assert "branches: [main]" in json.loads(templates[1])["drift"]
    assert 'function generateFiles' in html
    assert '<script type="module" src=' not in html
    assert "from './setup.mjs'" not in html
