import * as vscode from "vscode";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";
import { repoRoot } from "./git";

interface GitRepository {
  rootUri: vscode.Uri;
  inputBox: { value: string };
  state?: { HEAD?: { name?: string; commit?: string }; onDidChange: vscode.Event<void> };
}

interface GitApi { repositories: GitRepository[] }
interface GitExtension { getAPI(version: 1): GitApi }

// Adapted from Git ProLinter's src/scm.ts. Repositories discovered with Git
// are kept separate from native SCM handles, which can be unavailable.
export async function gitApi(activate = false): Promise<GitApi | undefined> {
  const extension = vscode.extensions.getExtension<GitExtension>("vscode.git");
  if (!extension || (!extension.isActive && !activate)) return undefined;
  try {
    const exported = extension.isActive ? extension.exports : await extension.activate();
    return exported?.getAPI(1);
  } catch {
    return undefined;
  }
}

function key(path: string): string {
  const normalized = resolve(path);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

function contains(dir: string, path: string): boolean {
  const rel = relative(key(dir), key(path));
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
}

function rootUri(context?: unknown): vscode.Uri | undefined {
  if (context instanceof vscode.Uri) return context;
  if (context && typeof context === "object" && "rootUri" in context && context.rootUri instanceof vscode.Uri) {
    return context.rootUri;
  }
  return undefined;
}

export async function chooseRepository(context: unknown, placeholder: string): Promise<string | undefined> {
  const folders = (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
  const explicit = rootUri(context);
  if (explicit) {
    const root = await repoRoot(explicit.fsPath);
    if (root) return root;
  }
  const [workspace, api] = await Promise.all([Promise.all(folders.map(repoRoot)), gitApi()]);
  const roots = new Map<string, string>();
  for (const root of workspace) if (root) roots.set(key(root), root);
  for (const repo of api?.repositories ?? []) {
    const root = repo.rootUri.fsPath;
    if (folders.some(folder => contains(folder, root))) roots.set(key(root), root);
  }
  const options = [...roots.values()];
  if (!options.length) return undefined;
  if (options.length === 1) return options[0];
  const selected = await vscode.window.showQuickPick(options.map(root => ({
    label: basename(root), description: root, root,
  })), { placeHolder: placeholder });
  return selected?.root ?? "";
}

export async function commitInput(root: string): Promise<GitRepository["inputBox"] | undefined> {
  const api = await gitApi(true);
  return api?.repositories.find(repo => key(repo.rootUri.fsPath) === key(root))?.inputBox;
}

export async function watchRepositoryHead(root: string, refresh: () => void): Promise<vscode.Disposable | undefined> {
  const api = await gitApi(true);
  const state = api?.repositories.find(repo => key(repo.rootUri.fsPath) === key(root))?.state;
  if (!state) return undefined;
  const head = () => `${state.HEAD?.name ?? ""}:${state.HEAD?.commit ?? ""}`;
  let previous = head();
  return state.onDidChange(() => {
    const current = head();
    if (current === previous) return;
    previous = current;
    refresh();
  });
}
