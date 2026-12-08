"""Build the static setup wizard with the current installer and Renovate templates."""

import argparse
import json
import runpy
import shutil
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
        "hosted": installer["BOOTSTRAP_RENOVATE"],
        "selfHosted": json.loads((examples / "renovate.json5").read_text(encoding="utf-8")),
        "runner": (examples / "renovate-runner.json").read_text(encoding="utf-8"),
        "renovateWorkflow": (examples / "renovate-workflow.yml").read_text(encoding="utf-8"),
    }
    output.mkdir(parents=True, exist_ok=True)
    for filename in ("index.html", "style.css", "setup.mjs", "app.mjs"):
        shutil.copyfile(root / "site" / filename, output / filename)
    (output / "templates.json").write_text(json.dumps(templates) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
