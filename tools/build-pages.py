"""Build the static setup wizard with the current installer and Renovate templates."""

import argparse
import json
import runpy
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    output = parser.parse_args().output
    root = Path(__file__).resolve().parents[1]
    installer = runpy.run_path(str(root / "tools/sync-vendored.py"))
    examples = root / "examples"
    drift = installer["BOOTSTRAP_WORKFLOW"]
    if "branches: [main]" not in drift:
        raise ValueError("The wizard must be updated to support the installer workflow's branch filter")

    templates = {
        "manifestSchema": json.loads(installer["STARTER_MANIFEST"])["$schema"],
        "drift": drift,
        "cliUrl": f"https://raw.githubusercontent.com/forbish/vendored/{installer['VENDORED_ACTION_REF']}/tools/sync-vendored.py",
        "hosted": installer["BOOTSTRAP_RENOVATE"],
        "selfHosted": json.loads((examples / "renovate.json5").read_text(encoding="utf-8")),
        "runner": (examples / "renovate-runner.json").read_text(encoding="utf-8"),
        "renovateWorkflow": (examples / "renovate-workflow.yml").read_text(encoding="utf-8"),
    }
    site = root / "site"
    html = (site / "index.html").read_text(encoding="utf-8")
    styles = (site / "style.css").read_text(encoding="utf-8")
    setup = (site / "setup.mjs").read_text(encoding="utf-8")
    app = (site / "app.mjs").read_text(encoding="utf-8")
    setup_import = "import { addFile, generateFiles, importManifest, renovateTargets } from './setup.mjs';\n"
    if not app.startswith(setup_import):
        raise ValueError("Wizard script no longer starts with its setup import")

    data = json.dumps(templates).replace("<", "\\u003c")
    scripts = (
        f'<script type="application/json" id="wizard-templates">{data}</script>\n'
        f'<script type="module">\n{setup}\n{app.removeprefix(setup_import)}</script>'
    )
    html = html.replace("<!-- wizard-styles -->", f"<style>\n{styles}</style>")
    html = html.replace("<!-- wizard-app -->", scripts)
    output.mkdir(parents=True, exist_ok=True)
    (output / "index.html").write_text(html, encoding="utf-8")


if __name__ == "__main__":
    main()
