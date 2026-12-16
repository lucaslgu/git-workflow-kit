import { execFile } from "node:child_process";

export type Change = { status: string; path: string; previous?: string };

export interface ReviewSnapshot {
  base: string;
  baseSha: string;
  headSha: string;
  mergeBase: string;
  branch?: string;
  title: string;
  localChanges: boolean;
  changes: Change[];
}

export class GitError extends Error {
  constructor(readonly code: "gitMissing" | "gitFailed" | "gitLimit" | "noHead" | "invalidBase" | "noMergeBase", message: string) {
    super(message);
  }
}

interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}

// The Git ProLinter runner pattern keeps cwd, arguments, cancellation and
// process results in one place. This runner has no credential or push paths.
function runGit(root: string, args: string[], signal?: AbortSignal): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    execFile("git", ["--literal-pathspecs", "-C", root, ...args], {
      encoding: "utf8",
      timeout: 12_000,
      maxBuffer: 12 * 1024 * 1024,
      windowsHide: true,
      signal,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" },
    }, (error, stdout, stderr) => {
      if (signal?.aborted || error?.name === "AbortError") return reject(new DOMException("Cancelled", "AbortError"));
      if (!error) return resolve({ code: 0, stdout, stderr });
      if (error.code === "ENOENT") return reject(new GitError("gitMissing", "Git was not found on PATH."));
      if (error.killed || error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
        return reject(new GitError("gitLimit", "Git exceeded the time or output limit."));
      }
      if (typeof error.code === "number") return resolve({ code: error.code, stdout, stderr });
      reject(new GitError("gitFailed", "Could not run Git."));
    });
  });
}

const stripLine = (text: string) => text.replace(/\r?\n$/, "");

async function gitValue(root: string, args: string[], signal?: AbortSignal): Promise<string | undefined> {
  const result = await runGit(root, args, signal);
  return result.code === 0 ? stripLine(result.stdout) : undefined;
}

async function revision(root: string, ref: string, signal?: AbortSignal): Promise<string | undefined> {
  if (!ref || ref.length > 400 || /[\r\n\0]/.test(ref)) return undefined;
  const value = await gitValue(root, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], signal);
  return /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value ?? "") ? value : undefined;
}

export function repoRoot(cwd: string): Promise<string | undefined> {
  return gitValue(cwd, ["rev-parse", "--show-toplevel"]);
}

export function currentBranch(root: string, signal?: AbortSignal): Promise<string | undefined> {
  return gitValue(root, ["symbolic-ref", "--quiet", "--short", "HEAD"], signal);
}

export async function defaultBase(root: string, branch?: string): Promise<string | undefined> {
  const preferred = branch ? await gitValue(root, ["config", "--get", `branch.${branch}.remote`]) : undefined;
  const remotes = (await gitValue(root, ["remote"]) ?? "").split("\n").filter(Boolean);
  const names = new Set([preferred, "origin", ...remotes]);
  for (const remote of names) {
    if (!remote || !remotes.includes(remote)) continue;
    const ref = await gitValue(root, ["symbolic-ref", "--quiet", `refs/remotes/${remote}/HEAD`]);
    if (ref && await revision(root, ref)) return ref.replace(/^refs\/remotes\//, "");
  }
  // A cached default can also exist when the remote config was removed.
  const cached = await gitValue(root, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"]);
  return cached && await revision(root, cached) ? cached.replace(/^refs\/remotes\//, "") : undefined;
}

export async function listBases(root: string): Promise<string[]> {
  const refs = await gitValue(root, [
    "for-each-ref", "--format=%(refname:short)%09%(symref)", "refs/heads", "refs/remotes",
  ]);
  return (refs ?? "").split("\n").flatMap(line => {
    const [ref, symbolic] = line.split("\t");
    return ref && !symbolic ? [ref] : [];
  });
}

export async function validBase(root: string, ref: string): Promise<boolean> {
  return !!await revision(root, ref);
}

export async function validBranchName(root: string, name: string): Promise<boolean> {
  return !!name && !name.startsWith("-") && !/[\r\n\0]/.test(name)
    && (await runGit(root, ["check-ref-format", `refs/heads/${name}`])).code === 0;
}

export async function stagedFileCount(root: string): Promise<number | undefined> {
  const staged = await gitValue(root, ["diff", "--cached", "--name-only", "-z", "--no-ext-diff", "--no-textconv", "--"]);
  return staged?.split("\0").filter(Boolean).length;
}

function parseChanges(text: string): Change[] {
  const columns = text.split("\0");
  const changes: Change[] = [];
  for (let at = 0; at < columns.length - 1;) {
    const status = columns[at++];
    const file = columns[at++];
    if (!status || !file) throw new GitError("gitFailed", "Git returned an incomplete change record.");
    if (/^[RC]/.test(status)) {
      const destination = columns[at++];
      if (!destination) throw new GitError("gitFailed", "Git returned an incomplete rename record.");
      changes.push({ status, path: destination, previous: file });
    } else {
      changes.push({ status, path: file });
    }
  }
  return changes;
}

export async function readReview(root: string, base: string, signal?: AbortSignal): Promise<ReviewSnapshot> {
  const [headSha, baseSha, branch] = await Promise.all([
    revision(root, "HEAD", signal), revision(root, base, signal), currentBranch(root, signal),
  ]);
  if (!headSha) throw new GitError("noHead", "Create the first commit before preparing a pull request.");
  if (!baseSha) throw new GitError("invalidBase", `Base '${base}' is not available locally.`);
  const mergeBase = await gitValue(root, ["merge-base", baseSha, headSha], signal);
  if (!mergeBase) throw new GitError("noMergeBase", "The histories have no available merge base. Check for a shallow clone or choose another base.");
  const [diff, title, local] = await Promise.all([
    runGit(root, ["diff", "--name-status", "-z", "--find-renames", "--no-ext-diff", "--no-textconv", mergeBase, headSha, "--"], signal),
    gitValue(root, ["show", "-s", "--format=%s", headSha], signal),
    runGit(root, ["status", "--porcelain=v1", "-z", "--untracked-files=normal"], signal),
  ]);
  if (diff.code !== 0 || local.code !== 0) throw new GitError("gitFailed", "Git could not read the changes for this comparison.");
  return { base, baseSha, headSha, mergeBase, branch, title: title ?? "", changes: parseChanges(diff.stdout), localChanges: !!local.stdout };
}

export async function snapshotIsCurrent(root: string, snapshot: ReviewSnapshot, signal?: AbortSignal): Promise<boolean> {
  const [head, base, branch] = await Promise.all([
    revision(root, "HEAD", signal), revision(root, snapshot.base, signal), currentBranch(root, signal),
  ]);
  return head === snapshot.headSha && base === snapshot.baseSha && branch === snapshot.branch;
}

export function committedText(root: string, sha: string, file: string, signal?: AbortSignal): Promise<string | undefined> {
  return runGit(root, ["cat-file", "blob", `${sha}:${file}`], signal).then(result => result.code === 0 ? result.stdout : undefined);
}

export async function changedLine(root: string, snapshot: ReviewSnapshot, change: Change, signal?: AbortSignal): Promise<number | undefined> {
  if (change.status.startsWith("D")) return undefined;
  const paths = change.previous ? [change.previous, change.path] : [change.path];
  const patch = await gitValue(root, [
    "diff", "--unified=0", "--find-renames", "--no-ext-diff", "--no-textconv",
    snapshot.mergeBase, snapshot.headSha, "--", ...paths,
  ], signal);
  const hunks = patch?.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm);
  if (!hunks) return undefined;
  for (const [, row, count] of hunks) {
    if (Number(row) > 0 && count !== "0") return Number(row) - 1;
  }
  return undefined;
}
