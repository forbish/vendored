import { generateFiles } from './setup.mjs';

const theme = document.querySelector('#theme');
const themeKey = 'vendored-theme';
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const page = document.documentElement;
try {
  const saved = localStorage.getItem(themeKey);
  if (saved === 'light' || saved === 'dark') page.dataset.theme = saved;
} catch {
  // Theme selection still works if the browser blocks storage.
}

function updateThemeButton() {
  const current = page.dataset.theme ?? (systemTheme.matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  theme.dataset.next = next;
  theme.title = `Switch to ${next} mode`;
  theme.setAttribute('aria-label', theme.title);
}

updateThemeButton();
theme.hidden = false;
systemTheme.addEventListener('change', updateThemeButton);
theme.addEventListener('click', () => {
  page.dataset.theme = theme.dataset.next;
  updateThemeButton();
  try {
    localStorage.setItem(themeKey, page.dataset.theme);
  } catch {
    // Leave the selected theme active for this page.
  }
});

const form = document.querySelector('#setup');
const sourceFields = form.querySelectorAll('[data-sources]');
const files = document.querySelector('#files');
const output = document.querySelector('#output');
const outputPath = document.querySelector('#output-path');
const status = document.querySelector('#status');
const copy = document.querySelector('#copy');
const download = document.querySelector('#download');
const help = document.querySelector('#mode-help');
const helpLink = help.querySelector('a');
const modeHelp = {
  manual: 'Change the pin in vendored.json and run sync whenever you want to update.',
  hosted: 'Install the Mend Renovate app. Run sync and commit the refreshed file on each pin PR.',
  'self-hosted': 'Set the RENOVATE_TOKEN repository secret, then run the Renovate workflow.',
};
let templates;
let generated = {};
let selected = 'vendored.json';

function paintOutput(value) {
  output.replaceChildren();
  let start = 0;
  for (const match of value.matchAll(/"(?:[^"\\]|\\.)*"(:)?/g)) {
    output.append(value.slice(start, match.index));
    const token = document.createElement('span');
    token.className = match[1] ? 'key' : 'value';
    token.textContent = match[0];
    output.append(token);
    start = match.index + match[0].length;
  }
  output.append(value.slice(start));
}

function selectFile(path) {
  selected = path;
  for (const button of files.children) {
    button.setAttribute('aria-pressed', String(button.dataset.path === path));
  }
  outputPath.textContent = path;
  paintOutput(generated[path]);
  status.textContent = '';
}

function render() {
  form.querySelector('[aria-invalid]')?.removeAttribute('aria-invalid');
  const settings = Object.fromEntries(
    Array.from(new FormData(form), ([key, value]) => [key, value.trim()]),
  );
  for (const field of sourceFields) {
    field.hidden = !field.dataset.sources.split(' ').includes(settings.sourceType);
  }
  if (settings.sourceType === 'url-files') {
    help.textContent = 'Direct URLs use a checksum and manual updates. Review the downloaded file and checksum together after syncing.';
  } else {
    help.replaceChildren(modeHelp[settings.mode] + ' ', helpLink);
  }
  if (!templates) return;
  files.replaceChildren();
  try {
    generated = generateFiles(settings, templates);
  } catch (error) {
    generated = {};
    if (error.field) form.elements[error.field].setAttribute('aria-invalid', 'true');
    outputPath.textContent = '';
    output.textContent = 'Complete the configuration to preview your files.';
    status.textContent = error.field ? error.message : 'The setup templates could not generate these files.';
    copy.disabled = download.disabled = true;
    return;
  }

  const paths = Object.keys(generated);
  for (const path of paths) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.path = path;
    button.textContent = path.split('/').pop();
    button.addEventListener('click', () => selectFile(path));
    files.append(button);
  }
  selectFile(paths.includes(selected) ? selected : paths[0]);
  copy.disabled = download.disabled = false;
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', render);
copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(generated[selected]);
    status.textContent = 'Copied.';
  } catch {
    status.textContent = 'Clipboard unavailable. Select the preview text or download the file.';
  }
});
download.addEventListener('click', () => {
  const file = new Blob([generated[selected]], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = selected.split('/').pop();
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  status.textContent = `Save to ${selected}.`;
});

try {
  const response = await fetch('./templates.json');
  if (!response.ok) throw new Error('Templates unavailable');
  templates = await response.json();
  render();
} catch {
  output.textContent = 'Setup templates could not load. Reload the page or use the documentation.';
}
