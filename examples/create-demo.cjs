const { execFileSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { dirname, resolve, join } = require('node:path');

const target = process.argv[2];
if (!target) throw new Error('Usage: node examples/create-demo.cjs <new-folder>');
const root = resolve(target);
mkdirSync(root);

function git(...args) {
  return execFileSync('git', [
    '-C', root, '-c', 'user.name=Git Workflow Kit Demo', '-c', 'user.email=demo@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=disabled-hooks', ...args,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function write(name, content) {
  const file = join(root, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

git('init', '-b', 'main');
write('README.md', `# Git Workflow Kit demo

Open this folder in VS Code and run **Git Workflow Kit: Prepare Pull Request**
(**Preparar PR** in Portuguese). The demo compares this branch with local
` + '`main`' + `.

Expect a warning at the route change in **Problems** and an unchecked
rollback item in the draft. Open **Output → Git Workflow Kit** for the exact
base and head used by the comparison.
`);
write('.git-workflow.yml', `version: 1
base: main
branch:
  pattern: '^(feat|fix|docs|chore)/[a-z0-9-]+$'
  template: '{type}/{slug}'
rules:
  - id: api-docs
    kind: requireAnyChangedPath
    whenChanged: ['src/api/**']
    requireChanged: ['docs/api/**']
    message: 'Document the customer API contract.'
  - id: migration-rollback
    kind: checklist
    whenChanged: ['db/migrations/**']
    text: 'Describe the rollback plan.'
`);
write('src/api/customers.ts', `export function customerKey(input: string) {
  return input;
}
`);
write('docs/api/customers.md', '# Customers\n\nThe route accepts a customer identifier.\n');
git('add', '.');
git('commit', '-m', 'chore: add demo baseline');
git('checkout', '-b', 'fix/customer-api');
write('src/api/customers.ts', `export function customerKey(input: string) {
  const key = input.trim();
  if (!key) throw new Error('Customer identifier is required');
  return key;
}
`);
write('db/migrations/002-customer-key.sql', 'ALTER TABLE customers ADD COLUMN normalized_key TEXT;\n');
git('add', '.');
git('commit', '-m', 'fix: validate customer identifier');
console.log(root);
