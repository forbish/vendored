import assert from 'node:assert/strict';
import test from 'node:test';
import { generateFiles } from '../site/setup.mjs';

const input = {
  repository: 'actions/checkout',
  tag: 'v7.0.1',
  source: 'LICENSE',
  target: 'vendor/checkout-LICENSE',
  branch: 'main',
  mode: 'manual',
};
const templates = {
  manifestSchema: 'https://example.com/vendored.schema.json',
  drift: 'branches: [main]\n',
  hosted: '{"extends":["github>forbish/vendored"]}\n',
  selfHosted: { packageRules: [{ postUpgradeTasks: { fileFilters: ['vendored.json', 'vendor/**'] } }] },
  runner: '{}\n',
  renovateWorkflow: 'name: Renovate\n',
};

test('generates a manifest and drift workflow for the selected default branch', () => {
  const files = generateFiles({ ...input, branch: 'release/stable' }, templates);
  assert.deepEqual(Object.keys(files), ['vendored.json', '.github/workflows/vendored-sync.yml']);
  assert.deepEqual(JSON.parse(files['vendored.json']).vendors[0], {
    id: 'actions/checkout',
    datasource: 'github-tags',
    depName: 'actions/checkout',
    versioning: 'semver',
    currentValue: 'v7.0.1',
    fetch: { type: 'github-tagged-files', repo: 'actions/checkout' },
    files: [{ source: 'LICENSE', target: 'vendor/checkout-LICENSE' }],
  });
  assert.equal(files['.github/workflows/vendored-sync.yml'], 'branches: ["release/stable"]\n');
});

test('selects hosted or self-hosted files and tracks the exact target', () => {
  const hosted = generateFiles({ ...input, mode: 'hosted' }, templates);
  assert.equal(hosted['.github/renovate.json5'], templates.hosted);
  assert.equal(Object.keys(hosted).length, 3);
  const selfHosted = generateFiles({ ...input, target: 'schemas/checkout-LICENSE', mode: 'self-hosted' }, templates);
  const config = JSON.parse(selfHosted['.github/renovate.json5']);
  assert.deepEqual(config.packageRules[0].postUpgradeTasks.fileFilters, ['vendored.json', 'schemas/checkout-LICENSE']);
  assert.equal(selfHosted['.github/renovate-runner.json'], templates.runner);
  assert.equal(selfHosted['.github/workflows/renovate.yml'], templates.renovateWorkflow);
  assert.equal(templates.selfHosted.packageRules[0].postUpgradeTasks.fileFilters[1], 'vendor/**');
});

test('rejects invalid input before exposing files', () => {
  for (const change of [
    { repository: 'https://github.com/actions/checkout' },
    { tag: 'invalid tag' },
    { source: '../LICENSE' },
    { target: '/LICENSE' },
    { target: 'nested/.GIT/config' },
    { target: 'tools/sync-vendored.py' },
    { target: 'vendor/*/LICENSE' },
    { branch: 'main\n malicious: true' },
  ]) assert.throws(() => generateFiles({ ...input, ...change }, templates));
});

test('exports a versionless direct URL with a checksum and no Renovate config', () => {
  const digest = 'a'.repeat(64);
  const files = generateFiles({
    ...input, sourceType: 'url-files', mode: 'self-hosted', url: 'https://example.com/project/config.json', digest,
  }, templates);
  assert.deepEqual(Object.keys(files), ['vendored.json', '.github/workflows/vendored-sync.yml']);
  assert.deepEqual(JSON.parse(files['vendored.json']).vendors[0], {
    id: input.target,
    fetch: { type: 'url-files' },
    files: [{ target: input.target, url: 'https://example.com/project/config.json', digest: 'sha256:' + digest }],
  });
  assert.throws(() => generateFiles({ ...input, sourceType: 'url-files', url: 'https://example.com/file', digest: 'wrong' }, templates), { field: 'digest' });
});

test('exports a GitHub commit pin for a reference without a release version', () => {
  const commit = 'a'.repeat(40);
  const files = generateFiles({
    ...input, sourceType: 'github-ref-files', ref: 'main', commit, mode: 'hosted', source: 'docs/User Guide.md',
  }, templates);
  assert.deepEqual(JSON.parse(files['vendored.json']).vendors[0], {
    id: input.repository,
    datasource: 'git-refs',
    depName: input.repository,
    packageName: 'https://github.com/actions/checkout',
    versioning: 'git',
    currentValue: 'main',
    currentDigest: commit,
    fetch: { type: 'github-ref-files', repo: input.repository },
    files: [{ target: input.target, source: 'docs/User Guide.md' }],
  });
  assert.ok(files['.github/renovate.json5']);
  assert.throws(() => generateFiles({ ...input, sourceType: 'github-ref-files', ref: 'main', commit: 'main' }, templates), { field: 'commit' });
});

test('exports a release asset with its filename and executable mode', () => {
  const files = generateFiles({
    ...input, sourceType: 'github-release-asset', asset: 'tool-linux-amd64', executable: 'on',
  }, templates);
  const [vendor] = JSON.parse(files['vendored.json']).vendors;
  assert.deepEqual(vendor.fetch, { type: 'github-release-asset', repo: input.repository, asset: 'tool-linux-amd64' });
  assert.deepEqual(vendor.files, [{ target: input.target, executable: true }]);
});

test('accepts GitHub tags outside SemVer', () => {
  const files = generateFiles({ ...input, tag: 'snapshot-2026-12-09' }, templates);
  const [vendor] = JSON.parse(files['vendored.json']).vendors;
  assert.equal(vendor.currentValue, 'snapshot-2026-12-09');
  assert.equal(vendor.versioning, 'loose');
});
