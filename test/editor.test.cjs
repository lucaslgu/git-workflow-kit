const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const Module = require('node:module');
const git = require('../out/git.js');

class Uri {
  constructor(fsPath) { this.fsPath = fsPath; }
  static file(path) { return new Uri(path); }
  toString() { return this.fsPath; }
}

function editor(roots) {
  const commands = new Map();
  const problems = new Map();
  const messages = [];
  const copies = [];
  const output = [];
  const documents = new Map();
  const providers = {};
  const picks = [];
  const inputs = [];
  const confirmations = [];
  let draftCount = 0;
  const repos = roots.map(root => ({ rootUri: Uri.file(root), inputBox: { value: '' } }));
  const disposables = () => ({ dispose() {} });
  const vscode = {
    Uri,
    EventEmitter: class { event = () => ({ dispose() {} }); fire() {} dispose() {} },
    TreeItem: class { constructor(label) { this.label = label; } },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } },
    CodeActionKind: { QuickFix: 'quickfix' },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    Range: class { constructor(line, col) { this.start = { line, character: col }; } },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    ProgressLocation: { Notification: 15 },
    env: { language: 'en', clipboard: { writeText: async value => copies.push(value) } },
    extensions: { getExtension: () => ({ isActive: true, exports: { getAPI: () => ({ repositories: repos }) } }) },
    languages: { registerCodeActionsProvider(_selector, provider) { providers.code = provider; return disposables(); }, createDiagnosticCollection: () => ({
      ...disposables(),
      set: (uri, values) => problems.set(uri.fsPath, values),
      delete: uri => problems.delete(uri.fsPath),
    }) },
    commands: {
      getCommands: async () => [...commands.keys()],
      registerCommand(id, action) { commands.set(id, action); return disposables(); },
      executeCommand: async (id, ...args) => commands.get(id)(...args),
    },
    workspace: {
      isTrusted: true,
      asRelativePath: () => "src/example.txt",
      workspaceFolders: roots.map(root => ({ uri: Uri.file(root) })),
      onDidCloseTextDocument: disposables,
      onDidChangeTextDocument: disposables,
      async openTextDocument(arg) {
        if (arg instanceof Uri && documents.has(arg.fsPath)) return documents.get(arg.fsPath);
        const uri = arg instanceof Uri ? arg : Uri.file('untitled:' + ++draftCount);
        const content = arg instanceof Uri ? await readFile(arg.fsPath, 'utf8') : arg.content;
        return {
          uri, text: content, isClosed: false, version: 1,
          lineCount: content.split('\n').length,
          getText() { return this.text; },
          lineAt(line) { return { range: new vscode.Range(line, 0) }; },
        };
      },
    },
    window: {
      registerTreeDataProvider(_id, provider) { providers.tree = provider; return disposables(); },
      async showQuickPick(items) {
        const index = picks.shift();
        return index === undefined ? undefined : items[index];
      },
      showInputBox: async () => inputs.shift(),
      showInformationMessage: async value => { messages.push(value); },
      showErrorMessage: async value => { messages.push(value); },
      showWarningMessage: async value => { messages.push(value); return confirmations.shift(); },
      async showTextDocument(doc) { vscode.window.activeTextEditor = { document: doc }; },
      createOutputChannel: () => ({ ...disposables(), appendLine: str => output.push(str), show() {} }),
      withProgress: async (_opts, run) => run({}, { onCancellationRequested: disposables }),
    },
  };
  const load = Module._load;
  Module._load = function(name, ...args) { return name === 'vscode' ? vscode : load.call(this, name, ...args); };
  try {
    for (const mod of ['extension', 'scm']) delete require.cache[require.resolve('../out/' + mod + '.js')];
    require('../out/extension.js').activate({ subscriptions: [] });
  } finally {
    Module._load = load;
  }
  return { commands, problems, messages, documents, output, copies, picks, inputs, confirmations, repos, vscode, providers };
}

async function rootsFor(t) {
  const parent = await mkdtemp(join(tmpdir(), 'gwk-editor-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const roots = [join(parent, 'one'), join(parent, 'two')];
  await Promise.all(roots.map(root => mkdir(root)));
  return roots;
}

test('Prepare PR publishes precise diagnostics, includes checklist and copies the edited draft', async t => {
  const [root] = await rootsFor(t);
  const mock = editor([root]);
  const config = `version: 1
base: main
rules:
  - id: docs
    kind: requireAnyChangedPath
    whenChanged: ['src/**']
    requireChanged: ['docs/**']
    message: Update the docs.
  - id: verify
    kind: checklist
    whenChanged: ['src/**']
    text: Verify the change.
`;
  await mkdir(join(root, 'src'));
  const file = join(root, 'src', 'example.txt');
  await writeFile(file, 'old\nnew\n');
  await writeFile(join(root, '.git-workflow.yml'), config);
  t.mock.method(git, 'repoRoot', async () => root);
  t.mock.method(git, 'currentBranch', async () => 'fix/example');
  t.mock.method(git, 'validBase', async () => true);
  t.mock.method(git, 'readReview', async () => ({
    branch: 'fix/example', base: 'main', headSha: 'headsha', baseSha: 'basesha', mergeBase: 'mergesha', title: 'fix: Update example',
    localChanges: true, changes: [{ status: 'M', path: 'src/example.txt' }],
  }));
  t.mock.method(git, 'snapshotIsCurrent', async () => true);
  t.mock.method(git, 'changedLine', async () => 1);
  t.mock.method(git, 'committedText', async () => 'old\nnew\n');
  await mock.commands.get('gitWorkflowKit.preparePr')({ rootUri: Uri.file(root) });
  const problems = mock.problems.get(file);
  assert.equal(problems[0].code, 'docs');
  const actions = mock.providers.code.provideCodeActions(await mock.vscode.workspace.openTextDocument(Uri.file(file)), undefined, {
    diagnostics: [problems[0], { source: 'TypeScript', message: 'unrelated issue' }],
  });
  assert.deepEqual(actions.map(action => action.title), ['Review Prompt in Chat', 'Copy AI Prompt']);
  const [review, copy] = actions;
  await mock.commands.get(copy.command.command)(...copy.command.arguments);
  assert.match(mock.copies.at(-1), /Rule: docs/);
  assert.match(mock.copies.at(-1), /File: "src\/example.txt"/);
  assert.doesNotMatch(mock.copies.at(-1), /old\nnew|unrelated issue/);
  const expectedPrompt = mock.copies.at(-1);
  const chatCalls = [];
  mock.commands.set('workbench.action.chat.open', async (...args) => { chatCalls.push(args); });
  const findingItem = mock.providers.tree.getChildren().find(item => item.label === 'Update the docs.');
  assert.equal(findingItem.command.command, review.command.command);
  await mock.commands.get(review.command.command)(...review.command.arguments);
  assert.deepEqual(chatCalls, [[{ query: expectedPrompt, isPartialQuery: true }]]);
  assert.equal(mock.copies.length, 1);
  mock.commands.set('workbench.action.chat.open', async () => { throw Error('Disabled'); });
  await mock.commands.get(review.command.command)(...review.command.arguments);
  assert.match(mock.messages.at(-1), /Chat is unavailable/);
  assert.equal(mock.copies.length, 2);
  mock.commands.delete('workbench.action.chat.open');
  await mock.commands.get(review.command.command)(...review.command.arguments);
  assert.equal(mock.copies.length, 3);
  assert.equal(mock.copies.at(-1), expectedPrompt);

  assert.ok(mock.providers.tree.getChildren().some(item => item.label === '1 findings · 1 checklist items'));

  assert.deepEqual(problems[0].range.start, { line: 1, character: 0 });
  assert.ok(mock.output.some(line => line.includes('HEAD: headsha')));
  assert.ok(mock.output.some(line => line.includes('Local uncommitted changes')));
  const draft = mock.vscode.window.activeTextEditor.document;
  assert.match(draft.text, /^# fix: Update example/);
  assert.match(draft.text, /- \[ \] Verify the change\./);
  assert.match(draft.text, /Compared base: main \(\x60basesha\x60\)/);
  assert.match(draft.text, /Analyzed HEAD: \x60headsha\x60/);
  assert.match(draft.text, /\[warning\] docs: Update the docs\. \(\x60src\/example\.txt\x60\)/);
  draft.text += '\nMy edited description.';
  await mock.commands.get('gitWorkflowKit.copyPrDraft')();
  assert.equal(mock.copies.at(-1), draft.text);
  const dirty = await mock.vscode.workspace.openTextDocument(Uri.file(file));
  dirty.text += 'local edit\n';
  mock.documents.set(file, dirty);
  await mock.commands.get('gitWorkflowKit.preparePr')({ rootUri: Uri.file(root) });
  assert.equal(mock.problems.has(file), false);
  assert.ok(mock.output.some(line => line.includes('Location unavailable in the current editor snapshot')));
});

test('commit preview respects multi-root selection and confirmation; branch and config actions are local', async t => {
  const roots = await rootsFor(t);
  const mock = editor(roots);
  t.mock.method(git, 'repoRoot', async path => path);
  t.mock.method(git, 'stagedFileCount', async () => 1);
  t.mock.method(git, 'validBranchName', async (_root, name) => name === 'fix/cafe-api');
  mock.repos[0].inputBox.value = 'another repository';
  mock.repos[1].inputBox.value = 'existing draft';
  for (const confirmed of [false, true]) {
    mock.picks.push(1, 0, 0);
    mock.inputs.push('Update API', 'APP-17', 'api', '');
    mock.confirmations.push(confirmed ? 'Replace Message' : undefined);
    await mock.commands.get('gitWorkflowKit.prepareCommit')();
    assert.equal(mock.repos[0].inputBox.value, 'another repository');
    assert.equal(mock.repos[1].inputBox.value, confirmed ? 'fix(api): Update API\n\nRefs: APP-17' : 'existing draft');
  }
  mock.picks.push(0, 0);
  mock.inputs.push('Café API', '');
  await mock.commands.get('gitWorkflowKit.suggestBranch')(Uri.file(roots[1]));
  assert.equal(mock.copies.at(-1), 'fix/cafe-api');
  await mock.commands.get('gitWorkflowKit.createConfig')(Uri.file(roots[1]));
  const file = join(roots[1], '.git-workflow.yml');
  await writeFile(file, 'version: 1\n# keep my settings\n');
  await mock.commands.get('gitWorkflowKit.createConfig')(Uri.file(roots[1]));
  assert.equal(await readFile(file, 'utf8'), 'version: 1\n# keep my settings\n');
});

test('Git HEAD watcher ignores status-only updates and refreshes on commit and branch changes', async t => {
  const [root] = await rootsFor(t);
  const mock = editor([root]);
  let listener;
  let disposed = false;
  const state = {
    HEAD: { name: 'fix/review', commit: 'first' },
    onDidChange(callback) {
      listener = callback;
      return { dispose: () => { disposed = true; } };
    },
  };
  mock.repos[0].state = state;
  const { watchRepositoryHead } = require('../out/scm.js');
  let refreshes = 0;
  const watch = await watchRepositoryHead(root, () => refreshes++);
  listener();
  assert.equal(refreshes, 0);
  state.HEAD.commit = 'second';
  listener();
  assert.equal(refreshes, 1);
  state.HEAD.name = 'main';
  listener();
  assert.equal(refreshes, 2);
  watch.dispose();
  assert.equal(disposed, true);
});
