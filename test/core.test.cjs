const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseConfig, ConfigError } = require('../out/config.js');
const { evaluate, draftPr, composeCommit, suggestBranch, english } = require('../out/workflow.js');

const sample = `version: 1
base: origin/main
branch:
  pattern: '^(fix|feat)/[a-z0-9-]+$'
  template: '{type}/{slug}'
commit:
  template: '{header}{bodyBlock}{ticketBlock}'
rules:
  - id: docs
    kind: requireAnyChangedPath
    whenChanged: [src/api/**]
    requireChanged: [docs/api/**]
    severity: warning
    message: Update API documentation.
  - id: rollback
    kind: checklist
    whenChanged: [db/migrations/**]
    text: Describe the rollback plan.
`;

test('config validates version, schema, aliases, and safe paths with line positions', () => {
  assert.equal(parseConfig().rules.length, 0);
  assert.equal(parseConfig(sample).base, 'origin/main');
  assert.throws(() => parseConfig('version: 2'), (e) => e instanceof ConfigError && e.line === 0 && e.key === 'version');
  assert.throws(() => parseConfig('version: 1\nbranch:\n  nonsense: true'), (e) => e.line === 2 && e.key === 'branch.nonsense');
  assert.throws(() => parseConfig('version: 1\npullRequest: {template: ../other.md}'), (e) => e.key === 'pullRequest.template');
  assert.throws(() => parseConfig('version: 1\npullRequest: {template: "C:/other.md"}'), (e) => e.key === 'pullRequest.template');
  assert.throws(() => parseConfig('version: 1\nversion: 1'), ConfigError);
  assert.throws(() => parseConfig('version: 1\nbase: &value main\nbranch: *value'), ConfigError);
  assert.throws(() => parseConfig('version: 1\ncommit: {template: "{unknown}"}'), (e) => e.key === 'commit.template');
  assert.throws(() => parseConfig('version: 1\nbranch: {pattern: "("}'), (e) => e.key === 'branch.pattern');
});

test('branches, renames, deleted requirements and migration checklist are evaluated by the diff', () => {
  const config = parseConfig(sample);
  const change = [
    { status: 'R100', previous: 'src/api/a.ts', path: 'src/archive/a.ts' },
    { status: 'D', path: 'docs/api/old.md' },
    { status: 'A', path: 'db/migrations/001.sql' },
  ];
  const review = evaluate(config, 'misc/api', change, english);
  assert.deepEqual(review.findings, [
    { id: 'branch-name', severity: 'warning', message: 'Branch misc/api does not match ^(fix|feat)/[a-z0-9-]+$.' },
    { id: 'docs', severity: 'warning', message: 'Update API documentation.', evidence: change[0] },
  ]);
  assert.deepEqual(review.checklist, ['Describe the rollback plan.']);
  assert.deepEqual(evaluate(config, 'fix/api', [...change, { status: 'A', path: 'docs/api/new.md' }], english).findings, []);
  assert.deepEqual(evaluate(config, undefined, [], english), { findings: [], checklist: [] });
});

test('branch and commit templates handle optional inputs deterministically', () => {
  const config = parseConfig(sample);
  assert.equal(suggestBranch(config, { type: 'fix', summary: '  Café do João  ', ticket: '' }), 'fix/cafe-do-joao');
  assert.equal(composeCommit(config, {
    type: 'fix', summary: 'Repair API', scope: 'auth', ticket: 'APP-12', body: 'Reset the session cursor.',
  }), 'fix(auth): Repair API\n\nReset the session cursor.\n\nRefs: APP-12');
  assert.equal(composeCommit(parseConfig(), { type: 'fix', summary: 'Repair API', scope: '', ticket: '', body: '' }), 'fix: Repair API');
  assert.throws(() => suggestBranch(config, { type: 'fix', summary: '🚀', ticket: '' }), /slug/);
});

test('editable draft retains change list and unchecked items with a minimal custom template', () => {
  const text = draftPr({
    title: 'fix: Update API',
    branch: 'fix/api',
    base: 'main',
    changes: [{ status: 'M', path: 'src/api/public.ts' }],
    checklist: ['Describe the rollback plan.'],
    template: '## Context\n\n{branch} to {base}',
  }, english);
  assert.match(text, /^# fix: Update API\n/);
  assert.match(text, /fix\/api to main/);
  assert.match(text, /M src\/api\/public\.ts/);
  assert.match(text, /- \[ \] Describe the rollback plan\./);
});
