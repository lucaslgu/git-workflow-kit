const assert = require('node:assert/strict');
const { writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const vscode = require('vscode');

exports.run = async () => {
  const output = process.env.GWK_SMOKE_RESULT;
  if (!output) throw new Error('GWK_SMOKE_RESULT is required.');
  try {
    const item = vscode.extensions.getExtension('lucaslgu.git-workflow-kit');
    assert.ok(item, 'VSIX must be installed in the isolated profile');
    assert.equal(item.packageJSON.version, require('../../package.json').version);
    const folder = vscode.workspace.workspaceFolders?.[0];
    assert.ok(folder, 'A Git demo workspace must be open');
    await item.activate();
    await vscode.commands.executeCommand('gitWorkflowKit.preparePr', { rootUri: folder.uri });
    const draft = vscode.window.activeTextEditor?.document;
    assert.equal(draft?.languageId, 'markdown');
    assert.match(draft.getText(), /^# fix: validate customer identifier/);
    assert.match(draft.getText(), /- \[ \] Describe the rollback plan\./);
    assert.match(draft.getText(), /Compared base: main \(\x60[a-f0-9]{40}\x60\)/);
    assert.match(draft.getText(), /Analyzed HEAD: \x60[a-f0-9]{40}\x60/);
    assert.match(draft.getText(), /\[warning\] api-docs: Document the customer API contract\./);
    const route = vscode.Uri.file(resolve(folder.uri.fsPath, 'src/api/customers.ts'));
    const findings = vscode.languages.getDiagnostics(route).filter(issue => issue.source === 'Git Workflow Kit');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].code, 'api-docs');
    assert.equal(findings[0].range.start.line, 1);
    assert.equal(findings[0].message, 'Document the customer API contract.');
    await writeFile(output, JSON.stringify({
      version: vscode.version, extension: item.extensionPath, fixture: folder.uri.fsPath,
      finding: findings[0].code, line: findings[0].range.start.line + 1, draft: draft.getText(),
    }, null, 2));
  } catch (error) {
    await writeFile(output, String(error.stack ?? error));
    throw error;
  }
};
