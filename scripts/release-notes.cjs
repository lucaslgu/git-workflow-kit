const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const read = file => readFileSync(join(root, file), 'utf8');
const manifest = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
if (manifest.version !== lock.version || manifest.version !== lock.packages[''].version) {
  throw new Error('The manifest and lockfile versions must match.');
}
const changelog = read('CHANGELOG.md').replace(/\r\n/g, '\n');
const sections = [...changelog.matchAll(/^## (\d+\.\d+\.\d+)(?:[ \t].*)?$/gm)];
if (sections[0]?.[1] !== manifest.version) {
  throw new Error('The current version must be the first versioned changelog entry.');
}
const notes = changelog.slice(sections[0].index, sections[1]?.index).trim();
if (!/^[-*] /m.test(notes)) {
  throw new Error('The current changelog entry must list at least one change.');
}
process.stdout.write(notes + '\n');
