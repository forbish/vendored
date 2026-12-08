const driftPath = '.github/workflows/vendored-sync.yml';
const renovatePath = '.github/renovate.json5';
const runnerPath = '.github/renovate-runner.json';
const renovateWorkflowPath = '.github/workflows/renovate.yml';
const reservedTargets = [
  'vendored.json', 'tools/sync-vendored.py', driftPath, renovatePath, runnerPath, renovateWorkflowPath,
];

function relativePath(path) {
  return path.split('/').every(part =>
    /^[a-z\d._-]+$/i.test(part) && !['.', '..', '.git'].includes(part.toLowerCase()) &&
    !part.endsWith('.'));
}

function reject(field, message) {
  throw Object.assign(new Error(message), { field });
}

function json(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

export function generateFiles({ repository, tag, source, target, branch, mode }, templates) {
  if (!/^[\w-]+\/[\w.-]+$/.test(repository) || repository.endsWith('.')) {
    reject('repository', 'Enter a GitHub repository as owner/repo.');
  }
  if (!/^v?\d+\.\d+\.\d+(?:-[a-z\d.-]+)?(?:\+[a-z\d.-]+)?$/i.test(tag)) {
    reject('tag', 'Enter a version tag such as v7.0.1.');
  }
  if (!relativePath(source)) {
    reject('source', 'Enter a relative file path such as config/settings.json.');
  }
  if (!relativePath(target) || reservedTargets.some(path => {
    const lower = target.toLowerCase();
    return lower === path || lower.startsWith(path + '/') || path.startsWith(lower + '/');
  })) {
    reject('target', 'Enter a relative file path that leaves the setup files intact.');
  }
  if (!relativePath(branch) || branch.startsWith('-') || branch.includes('..') ||
      branch.split('/').some(part => part.startsWith('.') || part.endsWith('.lock'))) {
    reject('branch', 'Enter the default Git branch, such as main or release/stable.');
  }

  const files = {
    'vendored.json': json({
      $schema: templates.manifestSchema,
      vendors: [{
        id: repository,
        datasource: 'github-releases',
        depName: repository,
        versioning: 'semver',
        currentValue: tag,
        fetch: { type: 'github-tagged-files', repo: repository },
        files: [{ source, target }],
      }],
    }),
    [driftPath]: templates.drift.replace('branches: [main]', `branches: [${JSON.stringify(branch)}]`),
  };

  if (mode === 'hosted') {
    files[renovatePath] = templates.hosted;
  } else if (mode === 'self-hosted') {
    const config = structuredClone(templates.selfHosted);
    const rule = config.packageRules.find(rule => rule.postUpgradeTasks);
    rule.postUpgradeTasks.fileFilters = ['vendored.json', target];
    files[renovatePath] = json(config);
    files[runnerPath] = templates.runner;
    files[renovateWorkflowPath] = templates.renovateWorkflow;
  }
  return files;
}
