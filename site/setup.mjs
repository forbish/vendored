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

function gitRef(value) {
  return typeof value === 'string' && /^[a-z\d._+/-]+$/i.test(value) &&
    !value.startsWith('-') && !value.includes('..') &&
    value.split('/').every(part => part && !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock'));
}

function vendorEntry({ sourceType, repository, tag, source, target, asset, url, digest, ref, commit, executable }) {
  const file = { target };
  if (executable) file.executable = true;
  if (sourceType === 'url-files') {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      reject('url', 'Enter the full HTTP or HTTPS download URL.');
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      reject('url', 'Enter an HTTP or HTTPS download URL without credentials.');
    }
    if (!/^(?:sha256:)?[a-f\d]{64}$/i.test(digest)) {
      reject('digest', 'Enter the 64-character SHA-256 checksum.');
    }
    file.url = parsed.href;
    file.digest = 'sha256:' + digest.toLowerCase().replace(/^sha256:/, '');
    return { id: target, fetch: { type: sourceType }, files: [file] };
  }

  if (!/^[\w-]+\/[\w.-]+$/.test(repository) || repository.endsWith('.')) {
    reject('repository', 'Enter a GitHub repository as owner/repo.');
  }
  const fetch = { type: sourceType, repo: repository };
  if (sourceType === 'github-release-asset') {
    if (!/^[a-z\d._+-]+$/i.test(asset) || asset === '.' || asset === '..') {
      reject('asset', 'Enter the filename published with the release.');
    }
    fetch.asset = asset;
  } else {
    if (!source || /[\\\u0000-\u001f\u007f]/.test(source) ||
        source.split('/').some(part => !part || part === '.' || part === '..')) {
      reject('source', 'Enter a relative file path such as config/settings.json.');
    }
    file.source = source;
  }

  const vendor = { id: repository, depName: repository, fetch, files: [file] };
  if (sourceType === 'github-ref-files') {
    if (!gitRef(ref)) reject('ref', 'Enter the upstream Git ref, such as main.');
    if (!/^[a-f\d]{40}$/i.test(commit)) reject('commit', 'Enter the full 40-character Git commit SHA.');
    return {
      ...vendor, datasource: 'git-refs', packageName: `https://github.com/${repository}`,
      versioning: 'git', currentValue: ref, currentDigest: commit.toLowerCase(),
    };
  }

  if (!gitRef(tag)) reject('tag', 'Enter the GitHub tag, such as v7.0.1.');
  const semver = /^v?\d+\.\d+\.\d+(?:-[a-z\d.-]+)?(?:\+[a-z\d.-]+)?$/i.test(tag);
  const datasource = sourceType === 'github-tagged-files' ? 'github-tags' : 'github-releases';
  return { ...vendor, datasource, versioning: semver ? 'semver' : 'loose', currentValue: tag };
}

function sameSettings(first, second) {
  return Object.keys(first).length === Object.keys(second).length &&
    Object.entries(first).every(([key, value]) => second[key] === value);
}

function sameSource(first, second) {
  const { files: firstFiles, id: firstId, fetch: firstFetch, ...firstPin } = first;
  const { files: secondFiles, id: secondId, fetch: secondFetch, ...secondPin } = second;
  return firstFetch.type !== 'url-files' &&
    sameSettings(firstFetch, secondFetch) && sameSettings(firstPin, secondPin);
}

function targetKey(target) {
  return target.replaceAll('\\', '/').split('/').filter(part => part && part !== '.').join('/').toLowerCase();
}

function appendTargets(targets, files) {
  for (const { target } of files) {
    const key = targetKey(target);
    if (targets.some(other => key === other || key.startsWith(other + '/') || other.startsWith(key + '/'))) {
      reject('target', `The destination ${target} already overlaps a file in the list.`);
    }
    targets.push(key);
  }
}

function mergeVendor(manifest, entry) {
  const targets = manifest.vendors.flatMap(vendor => vendor.files.map(file => targetKey(file.target)));
  appendTargets(targets, entry.files);
  const vendors = [...manifest.vendors];
  const match = vendors.findIndex(vendor => sameSource(vendor, entry));
  if (match !== -1) {
    const vendor = vendors[match];
    vendors[match] = { ...vendor, files: [...vendor.files, ...entry.files] };
  } else {
    let id = entry.id;
    for (let count = 2; vendors.some(vendor => vendor.id === id); count++) id = `${entry.id}-${count}`;
    vendors.push({ ...entry, id });
  }
  return { ...manifest, vendors };
}

export function addFile(manifest, settings) {
  const { target, sourceType = 'github-tagged-files' } = settings;
  if (!relativePath(target) || reservedTargets.some(path => {
    const lower = target.toLowerCase();
    return lower === path || lower.startsWith(path + '/') || path.startsWith(lower + '/');
  })) {
    reject('target', 'Enter a relative file path that leaves the setup files intact.');
  }
  return mergeVendor(manifest, vendorEntry({ ...settings, sourceType }));
}

export function importManifest(manifest, text) {
  let incoming;
  try {
    incoming = JSON.parse(text);
  } catch {
    throw new Error('Paste or choose a valid JSON manifest.');
  }
  if (!Array.isArray(incoming?.vendors) || incoming.vendors.some(vendor =>
    typeof vendor?.id !== 'string' || !vendor.id || typeof vendor.fetch?.type !== 'string' ||
    !Array.isArray(vendor.files) || vendor.files.length === 0 ||
    vendor.files.some(file => typeof file?.target !== 'string' || !targetKey(file.target)))) {
    throw new Error('The manifest needs a vendors array with source IDs, fetch types and file targets.');
  }
  if (new Set(incoming.vendors.map(vendor => vendor.id)).size !== incoming.vendors.length) {
    throw new Error('The imported manifest has duplicate vendor IDs.');
  }
  appendTargets([], incoming.vendors.flatMap(vendor => vendor.files));
  // Keep imported entries and their identifiers intact.
  const combined = { ...manifest, ...incoming };
  return manifest.vendors.reduce(mergeVendor, combined);
}

export function renovateTargets(manifest) {
  return manifest.vendors
    .filter(vendor => vendor.depName && vendor.datasource && vendor.currentValue)
    .flatMap(vendor => vendor.files.map(file => file.target));
}

export function generateFiles(settings, templates, manifest = addFile({ vendors: [] }, settings)) {
  const { branch, mode } = settings;
  if (!gitRef(branch)) {
    reject('branch', 'Enter the default Git branch, such as main or release/stable.');
  }

  const files = {
    'vendored.json': json({ $schema: templates.manifestSchema, ...manifest }),
    [driftPath]: templates.drift.replace('branches: [main]', `branches: [${JSON.stringify(branch)}]`),
  };

  const targets = renovateTargets(manifest);
  if (targets.length === 0) return files;
  if (mode === 'hosted') {
    files[renovatePath] = templates.hosted;
  } else if (mode === 'self-hosted') {
    const config = structuredClone(templates.selfHosted);
    const rule = config.packageRules.find(rule => rule.postUpgradeTasks);
    rule.postUpgradeTasks.fileFilters = ['vendored.json', ...targets];
    files[renovatePath] = json(config);
    files[runnerPath] = templates.runner;
    files[renovateWorkflowPath] = templates.renovateWorkflow;
  }
  return files;
}
