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
    datasource: 'github-releases',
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
    { tag: 'main' },
    { source: '../LICENSE' },
    { target: '/LICENSE' },
    { target: 'nested/.GIT/config' },
    { target: 'tools/sync-vendored.py' },
    { target: 'vendor/*/LICENSE' },
    { branch: 'main\n malicious: true' },
  ]) assert.throws(() => generateFiles({ ...input, ...change }, templates));
});
