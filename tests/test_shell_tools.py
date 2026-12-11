import hashlib
import os
import subprocess
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[1]
pytestmark = pytest.mark.skipif(os.name == "nt", reason="requires a POSIX shell")


def fake_command(directory: Path, name: str, script: str) -> None:
    path = directory / name
    path.write_text("#!/bin/sh\nset -eu\n" + script, encoding="utf-8")
    path.chmod(0o755)


def test_installer_requires_opt_in_to_replace_an_existing_script(tmp_path, monkeypatch):
    tools = tmp_path / "tools"
    tools.mkdir()
    existing = tools / "sync-vendored.py"
    existing.write_text("project script\n", encoding="utf-8")
    fake_command(tools, "curl", """printf '#!/usr/bin/env python3\\nprint("Vendored")\\n'\n""")
    monkeypatch.setenv("PATH", str(tools) + os.pathsep + os.environ["PATH"])
    monkeypatch.delenv("VENDORED_REPLACE", raising=False)
    command = ["sh", str(ROOT / "install.sh")]
    result = subprocess.run(command, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 1
    assert "VENDORED_REPLACE=1" in result.stderr
    assert existing.read_text(encoding="utf-8") == "project script\n"
    monkeypatch.setenv("VENDORED_REPLACE", "1")
    subprocess.run(command, cwd=tmp_path, capture_output=True, check=True)
    assert existing.read_text(encoding="utf-8").startswith("#!/usr/bin/env python3\n")


@pytest.mark.parametrize("with_bundle", [False, True])
def test_release_verifier_uses_same_attestation_identity(tmp_path, monkeypatch, with_bundle):
    (tmp_path / "asset").write_bytes(b"vendored artifact")
    digest = hashlib.sha256(b"vendored artifact").hexdigest()
    (tmp_path / "checksums.txt").write_text(f"{digest}  asset\n", encoding="utf-8")
    (tmp_path / "checksums.txt.sigstore.json").touch()
    fake_command(tmp_path, "cosign", "exit 0\n")
    fake_command(tmp_path, "gh", """printf '%s\\n' "$@" > args\n""")
    monkeypatch.setenv("PATH", str(tmp_path) + os.pathsep + os.environ["PATH"])
    command = ["sh", str(ROOT / "tools/verify-release-artifacts.sh"), "--tag", "v1.2.3"]
    extra = ["--attestation-bundle", "attestation.json"] if with_bundle else []
    subprocess.run(command + extra, cwd=tmp_path, capture_output=True, check=True)
    assert (tmp_path / "args").read_text(encoding="utf-8").splitlines() == [
        "attestation", "verify", "./checksums.txt", "--repo", "forbish/vendored",
        "--signer-workflow", "forbish/vendored/.github/workflows/release.yml",
        "--source-ref", "refs/tags/v1.2.3",
        *(["--bundle", "attestation.json"] if with_bundle else []),
    ]
