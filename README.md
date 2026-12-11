# Vendored

Vendored is a Renovate extension for syncing upstream files into your Git repository. Use it for scripts, configs, and schemas that you commit alongside your own code. Declare what to copy and where it belongs in `vendored.json`. Renovate finds new versions, and Vendored copies the pinned bytes and checks for drift. Self-hosted Renovate can include the refreshed files in the same PR.

## Quick start

Use the [setup wizard](https://forbish.github.io/vendored/) to build a manifest from GitHub tags, commits, release assets, or direct URLs. You can import an existing `vendored.json` to add files while preserving its entries. The generated CI workflow checks for drift using the [Vendored Action](action.yml) pinned to a commit. The Action supplies the Python CLI on the runner, so the consumer can commit just the manifest, workflow, and vendored files. For automatic update PRs, enable hosted or self-hosted Renovate in the consumer repository.

The Renovate preset tracks the root `vendored.json`. Tags that the wizard cannot map to a supported versioning scheme are marked for manual updates.

### Local CLI

The wizard and installer use the verified commit for the current stable Vendored release. The wizard's one-off sync, drift Action, and self-hosted runner use that same commit. For repeated local syncs, choose the wizard's tracked CLI copy in self-hosted mode or run the installer from the repository root with Python 3.10 or newer:

```sh
curl -fsSL https://raw.githubusercontent.com/forbish/vendored/main/install.sh | sh
```

The installer writes the sync script, an empty manifest, and the Action-based drift workflow. It creates a Renovate config if one is missing and gives wiring instructions for existing configs it cannot safely edit. If your default branch has a different name, change `main` in the drift workflow's push filter. To refresh a different installed copy, review the existing file and rerun the installer with `VENDORED_REPLACE=1` set for `sh`. Set `VENDORED_REF` for `sh` to install an explicitly chosen ref.

Put this example in `vendored.json`. It copies the license from a tagged GitHub repository into `vendor/`.

```json
{
  "$schema": "https://raw.githubusercontent.com/forbish/vendored/main/schemas/vendored.schema.json",
  "vendors": [
    {
      "id": "checkout-license",
      "datasource": "github-releases",
      "depName": "actions/checkout",
      "versioning": "semver",
      "currentValue": "v7.0.1",
      "fetch": { "type": "github-tagged-files", "repo": "actions/checkout" },
      "files": [{ "source": "LICENSE", "target": "vendor/checkout-LICENSE" }]
    }
  ]
}
```

Run `python3 tools/sync-vendored.py --id checkout-license`. Sync creates the file and its parent directories and records the digest. Run `python3 tools/sync-vendored.py --check`, then commit the manifest and the fetched file together. The [manifest schema](schemas/vendored.schema.json) describes the fields for other source types.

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

`--check` verifies URL files against their stored digests. For GitHub sources it skips the network only when the stored digest was recorded for the current download URL. Older manifests and changed pins are verified upstream. Run sync to record refreshed digests and their source URLs before committing an upstream change. For authenticated GitHub requests, set `GITHUB_TOKEN`, `RENOVATE_TOKEN`, or `GH_TOKEN`. Use a POSIX filesystem for targets with `executable: true`. On Windows, run sync and Git from WSL with the checkout on the Linux filesystem.

## Renovate

### Hosted Renovate

Install the [Mend Renovate app](https://github.com/apps/renovate) and keep `"github>forbish/vendored"` in your repo config's `extends` array. The [preset](default.json) lets Renovate propose new pins. When it opens a PR, check out the PR branch and use the wizard's one-off sync command or run `python3 tools/sync-vendored.py --id <id>` with an installed CLI. Commit the updated files and digests before merging. The standard hosted app restricts custom sync commands. If an older installer added a Vendored `postUpgradeTasks` rule, remove that rule when using the standard hosted app. [Mend hosted command policy](https://docs.renovatebot.com/mend-hosted/faq/#how-can-i-run-arbitrary-commands-through-postupgradetasks)

### Self-hosted Renovate

Use this path if you want the files and digests in Renovate’s initial PR. Run one Renovate instance per repo to avoid competing update PRs.

The example workflow downloads the release-pinned CLI and mounts it read-only at `/usr/local/bin/sync-vendored` inside the Renovate container. If you host Renovate separately, install the pinned CLI at that path in its execution environment.

1. Merge the [repo config example](examples/renovate.json5) into the existing Renovate config. Its `fileFilters` cover `vendored.json` and `vendor/**`. List any targets elsewhere explicitly.
2. Add or merge the [runner config](examples/renovate-runner.json) at `.github/renovate-runner.json` and the wizard's workflow at `.github/workflows/renovate.yml`. For manual setup, copy the [workflow template](examples/renovate-workflow.yml.in) and replace `VENDORED_CLI_REF` with the Vendored Action's pinned commit. If migrating an existing setup, replace the old checkout-script command and its allowlist entry together.
3. Set `RENOVATE_TOKEN` as an Actions secret using a bot credential scoped to this repo with permission to read issues, write branches, and open PRs. Run the **Renovate** workflow and check that its PR includes the pin, digests, and synced files. If your repo requires signed commits, use the GitHub App setup with `platformCommit` enabled. [Renovate Action authentication](https://github.com/renovatebot/github-action#example-with-github-app)

Select **Track a CLI copy for local use** in the wizard to add `vendor/vendored/sync-vendored.py` to the manifest. The first sync creates it. Renovate follows published Vendored releases and refreshes the copy in its PRs. The same option switches an imported CLI entry that tracked `main` to release tags. Run sync before committing a migrated manifest. Run the checked-in CLI with `python3 vendor/vendored/sync-vendored.py --root .`. The runner's executable pin is maintained separately.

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
