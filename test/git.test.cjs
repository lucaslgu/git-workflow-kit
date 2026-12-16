const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtemp, mkdir, writeFile, rename, rm, symlink } = require('node:fs/promises');
const { join } = require('node:path');
const { realpathSync } = require('node:fs');
const { tmpdir } = require('node:os');
const git = require('../out/git.js');
const { readRepoText } = require('../out/config.js');

async function fixture(t) {
  const root = realpathSync(await mkdtemp(join(tmpdir(), 'gwk-git-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  function run(...args) {
    return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  }
  run('init', '-b', 'main');
  run('config', 'user.name', 'Test User');
  run('config', 'user.email', 'example@example.invalid');
  run('config', 'commit.gpgsign', 'false');
  run('config', 'core.autocrlf', 'false');
  return { root, run };
}

test('preflight evaluates merge-base to pinned HEAD and excludes partial staging', async (t) => {
  const { root, run } = await fixture(t);
  await mkdir(join(root, 'src'));
  const previous = 'first paragraph\nsecond paragraph\nthird paragraph\n';
  await writeFile(join(root, 'src', 'old name.txt'), previous);
  run('add', '.');
  run('commit', '-m', 'initial');
  const divergedAt = run('rev-parse', 'HEAD');
  run('checkout', '-b', 'fix/review');
  await rename(join(root, 'src', 'old name.txt'), join(root, 'src', 'new name.txt'));
  await writeFile(join(root, 'src', 'new name.txt'), previous + 'new line\n');
  run('add', '.');
  run('commit', '-m', 'fix: update file');
  const head = run('rev-parse', 'HEAD');
  run('checkout', 'main');
  await writeFile(join(root, 'base only.txt'), 'base\n');
  run('add', '.');
  run('commit', '-m', 'update main');
  const base = run('rev-parse', 'HEAD');
  run('update-ref', 'refs/remotes/origin/main', base);
  run('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  run('checkout', 'fix/review');
  await writeFile(join(root, 'staged.txt'), 'index\n');
  run('add', 'staged.txt');
  await writeFile(join(root, 'staged.txt'), 'index and local\n');
  assert.equal(
    realpathSync.native(await git.repoRoot(join(root, 'src'))),
    realpathSync.native(root)
  );
  assert.equal(await git.defaultBase(root, 'fix/review'), 'origin/main');
  const snapshot = await git.readReview(root, 'main');
  assert.equal(snapshot.baseSha, base);
  assert.equal(snapshot.headSha, head);
  assert.equal(snapshot.mergeBase, divergedAt);
  assert.equal(snapshot.title, 'fix: update file');
  assert.equal(snapshot.localChanges, true);
  assert.equal(snapshot.changes.length, 1);
  assert.match(snapshot.changes[0].status, /^R\d{3}$/);
  assert.equal(snapshot.changes[0].previous, 'src/old name.txt');
  assert.equal(snapshot.changes[0].path, 'src/new name.txt');
  assert.equal(await git.changedLine(root, snapshot, snapshot.changes[0]), 3);
  assert.equal(await git.committedText(root, head, 'src/new name.txt'), previous + 'new line\n');
  assert.equal(await git.snapshotIsCurrent(root, snapshot), true);
  run('update-ref', 'refs/heads/main', divergedAt);
  assert.equal(await git.snapshotIsCurrent(root, snapshot), false);
});

test('missing and unrelated refs surface actionable failures', async (t) => {
  const { root, run } = await fixture(t);
  await assert.rejects(git.readReview(root, 'main'), (e) => e.code === 'noHead');
  run('commit', '--allow-empty', '-m', 'one');
  await assert.rejects(git.readReview(root, 'missing'), (e) => e.code === 'invalidBase');
  await assert.rejects(git.readReview(root, '-option'), (e) => e.code === 'invalidBase');
  run('checkout', '--orphan', 'independent');
  run('commit', '--allow-empty', '-m', 'two');
  await assert.rejects(git.readReview(root, 'main'), (e) => e.code === 'noMergeBase');
  assert.equal(await git.validBranchName(root, 'fix/api'), true);
  assert.equal(await git.validBranchName(root, 'fix/../escape'), false);
});

test('template reads reject path traversal and a symlink out of the repository', async (t) => {
  const { root } = await fixture(t);
  await writeFile(join(root, 'template.md'), '# local');
  assert.equal(await readRepoText(root, 'template.md'), '# local');
  assert.equal(await readRepoText(root, 'missing.md'), undefined);
  await assert.rejects(readRepoText(root, '../private.md'), /relative path/);
  await symlink(realpathSync(tmpdir()), join(root, 'external'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(readRepoText(root, 'external'), /outside/);
});
