# Vendored

Keep exact copies of upstream files in Git. `vendored.json` records where each file comes from and where it belongs. The sync tool fetches the pinned bytes, and Renovate can open PRs that update the pin and the files together.

## Quick start

From the root of the repo that will hold the files, with Python 3.10 or newer:

```sh
curl -fsSL https://raw.githubusercontent.com/forbish/vendored/main/install.sh | sh
```

The installer writes the sync script, an empty manifest, and a CI drift check. It creates a Renovate config if one is missing and gives wiring instructions for existing configs it cannot safely edit. Re-run the installer to refresh the tool.

1. Add a source and its target files to `vendored.json`. Use the [manifest schema](schemas/vendored.schema.json) for field definitions.
2. Create the target files for a new entry, then run `python3 tools/sync-vendored.py --id <id>` to populate them and record their digests.
3. Commit the manifest and synced files together.

| Fetch type | Upstream reference |
| --- | --- |
| `github-tagged-files` | Files at a GitHub tag |
| `github-ref-files` | Files at a pinned Git commit |
| `github-release-asset` | A named GitHub release asset |
| `url-files` | URLs with SHA-256 digests in the manifest |

```sh
python3 tools/sync-vendored.py         # Sync all entries
python3 tools/sync-vendored.py --check # Check local files against stored digests
python3 tools/sync-vendored.py --help  # Selectors, alternate manifests, and setup commands
```

`--check` verifies URL files against their stored digests. For GitHub sources it skips the network only when the stored digest was recorded for the current download URL. Older manifests and changed pins are verified upstream. Run sync to record refreshed digests and their source URLs before committing an upstream change. For authenticated GitHub requests, set `GITHUB_TOKEN`, `RENOVATE_TOKEN`, or `GH_TOKEN`.

## Automate updates with Renovate

Extend the [shared preset](default.json) with `"extends": ["github>forbish/vendored"]`. Use the [example config](examples/renovate.json5) to run `python3 tools/sync-vendored.py --id {{{depName}}}` as a `postUpgradeTasks` command. Add your manifest targets to the task’s `fileFilters` so Renovate includes them in its PRs. The [self-hosted workflow example](examples/renovate-workflow.yml) shows how to allow the command.

This repo uses the same sync tool to track the [Renovate schema](.github/renovate-schema.json) beside its own [bot config](.github/renovate.json5).

## Verify release downloads

```sh
tools/verify-release-artifacts.sh --dir <download-dir> --tag vX.Y.Z
```

The verifier checks the Cosign bundle for `checksums.txt`, the hashes of both archives and the SBOM, and GitHub’s provenance attestation. Install `cosign` and `gh` to run it.

## Tests

```sh
python3 -m pytest tests/
```
