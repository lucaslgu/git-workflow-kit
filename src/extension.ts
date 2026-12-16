import * as vscode from "vscode";
import { lstat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ConfigError, configName, exampleConfig, existingRepoFile, parseConfig, readRepoText, Severity } from "./config";
import {
  changedLine, committedText, currentBranch, defaultBase, GitError, listBases, readReview,
  ReviewSnapshot, snapshotIsCurrent, stagedFileCount, validBase, validBranchName,
} from "./git";
import { localize } from "./locale";
import { chooseRepository, commitInput, watchRepositoryHead } from "./scm";
import { assistantPrompt, copyPromptCommand, promptActionLabels, reviewPromptCommand } from "./assistant-prompt";
import { createReviewView, reviewViewId } from "./review-view";
import { composeCommit, describeChange, draftPr, evaluate, Finding, suggestBranch } from "./workflow";

const prefix = "gitWorkflowKit.";
const types = ["fix", "feat", "docs", "chore", "refactor", "test", "build", "ci", "perf", "style", "revert"];
const severity = (value: Severity) => ({
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  info: vscode.DiagnosticSeverity.Information,
})[value];

interface LocatedFinding {
  document: vscode.TextDocument;
  version: number;
  line: number;
  finding: Finding;
}

export function activate(context: vscode.ExtensionContext): void {
  const { t, labels } = localize(vscode.env.language);
  const problems = vscode.languages.createDiagnosticCollection("Git Workflow Kit");
  const output = vscode.window.createOutputChannel("Git Workflow Kit");
  const diagnostics = new Map<string, vscode.Uri[]>();
  const jobs = new Map<string, AbortController>();
  const drafts = new Set<string>();
  const portuguese = vscode.env.language.toLowerCase() === "pt-br";
  const reviewView = createReviewView(portuguese);
  const watches = new Map<string, vscode.Disposable>();
  context.subscriptions.push(reviewView.changed, vscode.window.registerTreeDataProvider(reviewViewId, reviewView.provider), {
    dispose: () => watches.forEach(watch => watch.dispose()),
  });
  context.subscriptions.push(problems, output, {
    dispose: () => jobs.forEach(job => job.abort()),
  });

  function clearRepo(root: string): void {
    for (const uri of diagnostics.get(root) ?? []) problems.delete(uri);
    diagnostics.delete(root);
  }

  function diagnostic(at: vscode.Range, finding: Finding): vscode.Diagnostic {
    const issue = new vscode.Diagnostic(at, finding.message, severity(finding.severity));
    issue.source = "Git Workflow Kit";
    issue.code = finding.id;
    return issue;
  }

  function publish(root: string, entries: LocatedFinding[]): Set<Finding> {
    const files = new Map<string, { uri: vscode.Uri; values: vscode.Diagnostic[] }>();
    const located = new Set<Finding>();
    for (const item of entries) {
      if (item.version !== item.document.version) continue;
      const key = item.document.uri.toString();
      const file = files.get(key) ?? { uri: item.document.uri, values: [] };
      file.values.push(diagnostic(item.document.lineAt(item.line).range, item.finding));
      files.set(key, file);
      located.add(item.finding);
    }
    for (const { uri, values } of files.values()) problems.set(uri, values);
    diagnostics.set(root, [...files.values()].map(file => file.uri));
    return located;
  }

  async function configuration(root: string) {
    try {
      return parseConfig(await readRepoText(root, configName));
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
      const uri = vscode.Uri.file(resolve(root, configName));
      const line = Math.max(0, error.line);
      const col = Math.max(0, error.column);
      problems.set(uri, [diagnostic(new vscode.Range(line, col, line, col + 1), {
        id: error.key, severity: "error", message: error.message,
      })]);
      diagnostics.set(root, [...(diagnostics.get(root) ?? []), uri]);
      throw new Error(t("configError", error.key, line + 1, error.message));
    }
  }

  async function getRoot(context: unknown): Promise<string | undefined> {
    if (!vscode.workspace.isTrusted) throw new Error(t("trusted"));
    const root = await chooseRepository(context, t("chooseRepo"));
    if (root === undefined) throw new Error(t("noRepo"));
    return root || undefined;
  }

  async function pickBase(root: string, branch: string | undefined): Promise<string | undefined> {
    const names = (await listBases(root)).filter(ref => ref !== branch);
    const selected = await vscode.window.showQuickPick([
      ...names.map(ref => ({ label: ref, ref })),
      { label: t("manualRef"), ref: "" },
    ], { placeHolder: t("chooseBase") });
    if (!selected) return undefined;
    if (selected.ref) return selected.ref;
    return vscode.window.showInputBox({
      prompt: t("baseInput"),
      validateInput: async value => await validBase(root, value.trim()) ? undefined : t("invalidBase"),
    }).then(value => value?.trim());
  }

  async function locate(root: string, snapshot: ReviewSnapshot, finding: Finding, signal: AbortSignal): Promise<LocatedFinding | undefined> {
    if (!finding.evidence) return undefined;
    const change = finding.evidence;
    try {
      const file = await existingRepoFile(root, change.path);
      if (!file || change.status.startsWith("D")) return undefined;
      // Points at a checked-out regular path. Symlink aliases belong in the summary.
      const uri = vscode.Uri.file(resolve(root, change.path));
      if (!(await lstat(uri.fsPath)).isFile()) return undefined;
      const [line, committed] = await Promise.all([
        changedLine(root, snapshot, change, signal),
        committedText(root, snapshot.headSha, change.path, signal),
      ]);
      if (line === undefined || !committed || committed.includes("\0")) return undefined;
      const document = await vscode.workspace.openTextDocument(uri);
      const normalize = (text: string) => text.replace(/\r\n/g, "\n");
      if (line >= document.lineCount || normalize(document.getText()) !== normalize(committed)) return undefined;
      return { finding, line, document, version: document.version };
    } catch (error) {
      if (signal.aborted) throw error;
      return undefined;
    }
  }

  async function preparePr(commandContext: unknown, chooseBase: boolean, background?: { root: string; base: string }): Promise<void> {
    const root = background?.root ?? await getRoot(commandContext);
    if (!root) return;
    jobs.get(root)?.abort();
    const job = new AbortController();
    jobs.set(root, job);
    clearRepo(root);

    try {
      const config = await configuration(root);
      const branch = await currentBranch(root, job.signal);
      if (!await validBase(root, "HEAD")) throw new GitError("noHead", t("noHead"));
      const base = background?.base ?? (chooseBase ? await pickBase(root, branch)
        : config.base ?? await defaultBase(root, branch) ?? await pickBase(root, branch));
      if (!base || job.signal.aborted) return;
      await vscode.window.withProgress({
        location: background ? vscode.ProgressLocation.Window : vscode.ProgressLocation.Notification,
        title: t("compare"), cancellable: !background,
      }, async (_progress, token) => {
        const cancel = token.onCancellationRequested(() => job.abort());
        if (token.isCancellationRequested) job.abort();
        try {
          const snapshot = await readReview(root, base, job.signal);
          const { findings, checklist } = evaluate(config, snapshot.branch, snapshot.changes, labels);
          const locations: LocatedFinding[] = [];
          for (const finding of findings) {
            const at = await locate(root, snapshot, finding, job.signal);
            if (at) locations.push(at);
          }
          const templateFile = config.pullRequest.template;
          const template = templateFile && await readRepoText(root, templateFile);
          if (templateFile && template === undefined) throw new Error(t("templateMissing", templateFile));
          if (job.signal.aborted) return;
          if (!await snapshotIsCurrent(root, snapshot, job.signal)) throw new Error(t("stale"));
          const title = snapshot.changes.length && snapshot.title ? snapshot.title : snapshot.branch ?? t("untitled");
          const content = draftPr({
            title, branch: snapshot.branch ?? snapshot.headSha, base,
            changes: snapshot.changes, checklist, template: template || undefined,
            preflight: { baseSha: snapshot.baseSha, headSha: snapshot.headSha, findings },
          }, labels);
          const document = background ? undefined : await vscode.workspace.openTextDocument({ language: "markdown", content });
          if (job.signal.aborted) return;
          const found = publish(root, locations);
          output.appendLine(t("snapshot", root, base, snapshot.baseSha, snapshot.headSha, snapshot.mergeBase));
          if (snapshot.localChanges) output.appendLine(t("localChanges"));
          if (!findings.length) output.appendLine(t("noFindings"));
          for (const issue of findings) {
            const path = issue.evidence && describeChange(issue.evidence);
            const fallback = path && !found.has(issue) ? ` — ${t("duringSnapshot")}` : "";
            output.appendLine(`[${issue.severity}] ${issue.id}: ${issue.message}${path ? ` (${path})` : ""}${fallback}`);
          }
          output.appendLine(`\n${t("paths")}`);
          for (const change of snapshot.changes) output.appendLine(describeChange(change));
          if (checklist.length) {
            output.appendLine(`\n${labels.checklist}`);
            for (const item of checklist) output.appendLine(`[ ] ${item}`);
          }
          output.appendLine("");
          reviewView.update({ root, snapshot, findings, checklist, draft: document?.uri });
          if (!document) return;
          drafts.add(document.uri.toString());
          await vscode.window.showTextDocument(document, { preview: false });
          watches.get(root)?.dispose();
          const watch = await watchRepositoryHead(root, () => {
            const enabled = vscode.workspace.getConfiguration("gitWorkflowKit", vscode.Uri.file(root)).get("autoRefresh", false);
            if (!enabled) return;
            void preparePr(undefined, false, { root, base }).catch(error => {
              if (!(error instanceof Error) || error.name !== "AbortError") output.appendLine(String(error));
            });
          });
          if (watch && !job.signal.aborted) watches.set(root, watch);
          else watch?.dispose();
          void vscode.window.showInformationMessage(t("findings", findings.length, checklist.length), t("draftCopy"), t("results")).then(async action => {
            if (action === t("draftCopy") && !document.isClosed) await copy(document.getText());
            if (action === t("results")) output.show();
          }).then(undefined, error => output.appendLine(String(error)));
        } finally {
          cancel.dispose();
        }
      });
    } finally {
      if (jobs.get(root) === job) jobs.delete(root);
    }
  }

  async function copy(text: string): Promise<void> {
    await vscode.env.clipboard.writeText(text);
    void vscode.window.showInformationMessage(t("copied"));
  }

  async function inputIdentity(branch: boolean) {
    const type = await vscode.window.showQuickPick(types, { placeHolder: t("type") });
    if (!type) return undefined;
    const summary = await vscode.window.showInputBox({
      prompt: t("summary"),
      validateInput: value => value.trim() && (!branch || /[\p{L}\p{N}]/u.test(value)) ? undefined : t(branch ? "slug" : "required"),
    });
    if (summary === undefined) return undefined;
    const ticket = await vscode.window.showInputBox({ prompt: t("optionalTicket") });
    if (ticket === undefined) return undefined;
    return { type, summary: summary.trim(), ticket: ticket.trim() };
  }

  async function previewBranch(commandContext: unknown): Promise<void> {
    const root = await getRoot(commandContext);
    if (!root) return;
    const config = await configuration(root);
    const identity = await inputIdentity(true);
    if (!identity) return;
    if (!/[a-z0-9]/i.test(identity.summary.normalize("NFD"))) throw new Error(t("slug"));
    const branch = suggestBranch(config, identity);
    if (!await validBranchName(root, branch) || (config.branch.pattern && !config.branch.pattern.test(branch))) {
      throw new Error(t("suggestionInvalid"));
    }
    const selected = await vscode.window.showQuickPick([{ label: branch, description: t("copy") }], { title: t("previewBranch") });
    if (selected) await copy(branch);
  }

  async function prepareCommit(commandContext: unknown): Promise<void> {
    const root = await getRoot(commandContext);
    if (!root) return;
    const config = await configuration(root);
    const identity = await inputIdentity(false);
    if (!identity) return;
    const scope = await vscode.window.showInputBox({ prompt: t("optionalScope") });
    if (scope === undefined) return;
    const body = await vscode.window.showInputBox({ prompt: t("optionalBody") });
    if (body === undefined) return;
    const message = composeCommit(config, { ...identity, scope, body });
    if (!message) throw new Error(t("required"));
    const doc = await vscode.workspace.openTextDocument({ language: "plaintext", content: message });
    await vscode.window.showTextDocument(doc, { preview: true });
    const [box, count] = await Promise.all([commitInput(root), stagedFileCount(root)]);
    const options = [{ label: t("copy"), description: box ? undefined : t("noScm"), value: "copy" }];
    if (box) options.unshift({ label: t("apply"), description: undefined, value: "apply" });
    const selected = await vscode.window.showQuickPick(options, {
      title: t("previewCommit"), placeHolder: count === undefined ? undefined : t("staged", count),
    });
    const text = doc.getText().trim();
    if (!selected || !text) return;
    if (selected.value === "copy" || !box) return copy(text);
    const previous = box.value;
    if (previous && previous !== text) {
      const confirm = await vscode.window.showWarningMessage(t("confirmReplace"), { modal: true }, t("replace"));
      if (confirm !== t("replace")) return;
    }
    if (box.value !== previous) throw new Error(t("inputChanged"));
    box.value = text;
    void vscode.window.showInformationMessage(t("applied"));
  }

  async function createConfig(commandContext: unknown): Promise<void> {
    const root = await getRoot(commandContext);
    if (!root) return;
    try {
      await writeFile(resolve(root, configName), exampleConfig, { encoding: "utf8", flag: "wx" });
      void vscode.window.showInformationMessage(t("configCreated"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      void vscode.window.showInformationMessage(t("configExists"));
    }
    const file = await existingRepoFile(root, configName);
    if (file) await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)), { preview: false });
  }

  function register(name: string, action: (commandContext: unknown) => Promise<void>) {
    context.subscriptions.push(vscode.commands.registerCommand(prefix + name, async (commandContext: unknown) => {
      try {
        await action(commandContext);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        const message = error instanceof GitError ? t(error.code) : error instanceof Error ? error.message : String(error);
        output.appendLine(message);
        if (error instanceof GitError && error.code === "invalidBase") {
          void vscode.window.showErrorMessage(message, t("chooseBase")).then(action => {
            if (action) return vscode.commands.executeCommand(prefix + "preparePrWithBase", commandContext);
            return undefined;
          });
        } else {
          void vscode.window.showErrorMessage(message);
        }
      }
    }));
  }

  register("preparePr", input => preparePr(input, false));
  register("preparePrWithBase", input => preparePr(input, true));
  register("prepareCommit", prepareCommit);
  register("suggestBranch", previewBranch);
  register("createConfig", createConfig);
  register("copyPrDraft", async () => {
    const document = vscode.window.activeTextEditor?.document;
    if (!document || !drafts.has(document.uri.toString())) throw new Error(t("noDraft"));
    await copy(document.getText());
  });
  const promptLabels = promptActionLabels(portuguese);
  const openChatCommand = "workbench.action.chat.open";

  async function handleFindingPrompt(finding: Finding, openInChat: boolean): Promise<void> {
    if (!vscode.workspace.isTrusted || !finding || typeof finding.id !== "string" || typeof finding.message !== "string") return;
    const query = assistantPrompt(finding, portuguese);
    if (openInChat) {
      try {
        if ((await vscode.commands.getCommands()).includes(openChatCommand)) {
          // A plain string or a query without this flag submits the message.
          await vscode.commands.executeCommand(openChatCommand, { query, isPartialQuery: true });
          return;
        }
      } catch {
        // Older builds or disabled chat can reject the command.
      }
    }

    await vscode.env.clipboard.writeText(query);
    const message = openInChat
      ? portuguese
        ? "Chat integrado indisponível. Prompt copiado para colar no seu assistente."
        : "Integrated Chat is unavailable. The prompt was copied for you to paste into your assistant."
      : portuguese
        ? "Prompt copiado. Cole no chat do seu assistente e revise antes de enviar."
        : "Prompt copied. Paste it into your assistant’s chat and review it before sending.";
    void vscode.window.showInformationMessage(message);
  }

  context.subscriptions.push(
    vscode.commands.registerCommand(reviewPromptCommand, (finding: Finding) => handleFindingPrompt(finding, true)),
    vscode.commands.registerCommand(copyPromptCommand, (finding: Finding) => handleFindingPrompt(finding, false)),
    vscode.languages.registerCodeActionsProvider({ scheme: "file" }, {
      provideCodeActions(document, _range, actionContext) {
        return actionContext.diagnostics.filter(issue => issue.source === "Git Workflow Kit").flatMap(issue => {
          const file = vscode.workspace.asRelativePath(document.uri, false);
          const finding: Finding = {
            id: String(issue.code ?? "preflight"), message: issue.message, severity: "warning",
            evidence: { status: "M", path: file === document.uri.fsPath ? document.uri.path.split("/").at(-1) ?? file : file },
          };
          return [
            { command: reviewPromptCommand, title: promptLabels.review },
            { command: copyPromptCommand, title: promptLabels.copy },
          ].map(command => {
            const action = new vscode.CodeAction(command.title, vscode.CodeActionKind.QuickFix);
            action.diagnostics = [issue];
            action.command = { ...command, arguments: [finding] };
            return action;
          });
        });
      },
    }, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }),
    vscode.workspace.onDidCloseTextDocument(doc => {
      drafts.delete(doc.uri.toString());
      reviewView.closeDraft(doc.uri);
    }),
    vscode.workspace.onDidChangeTextDocument(event => {
      if (event.contentChanges.length) problems.delete(event.document.uri);
    }),
  );
}
