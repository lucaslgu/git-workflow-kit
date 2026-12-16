import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { isNode, LineCounter, parseDocument } from "yaml";

export const configName = ".git-workflow.yml";
export const commitTokens = ["header", "type", "summary", "scope", "body", "ticket", "bodyBlock", "ticketBlock"];
export const branchTokens = ["type", "slug", "ticket"];
export const prTokens = ["title", "branch", "base", "changes", "checklist"];
export type Severity = "error" | "warning" | "info";

type Rule = { id: string; whenChanged: string[] } & (
  | { kind: "requireAnyChangedPath"; requireChanged: string[]; severity: Severity; message: string }
  | { kind: "checklist"; text: string }
);

export interface Config {
  base?: string;
  branch: { pattern?: RegExp; patternText?: string; template: string };
  commit: { template: string };
  pullRequest: { template?: string };
  rules: Rule[];
}

export class ConfigError extends Error {
  constructor(readonly key: string, readonly line: number, message: string, readonly column = 0) {
    super(message);
  }
}

type FieldPath = (string | number)[];
type MapValue = Record<string, unknown>;

export function validRelative(file: string): boolean {
  return !!file && !/[\\\x00:]/.test(file)
    && file.split("/").every(part => part && part !== "." && part !== "..");
}

export async function existingRepoFile(root: string, file: string): Promise<string | undefined> {
  if (!validRelative(file)) throw new Error("Use a repository-relative path with '/' separators.");
  try {
    const canonicalRoot = await realpath(root);
    const canonicalFile = await realpath(resolve(canonicalRoot, file));
    const fromRoot = relative(canonicalRoot, canonicalFile);
    if (isAbsolute(fromRoot) || fromRoot === ".." || fromRoot.startsWith(".." + sep)) {
      throw new Error("The resolved file is outside the repository.");
    }
    return canonicalFile;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function readRepoText(root: string, file: string): Promise<string | undefined> {
  const target = await existingRepoFile(root, file);
  if (!target) return undefined;
  const info = await stat(target);
  if (!info.isFile() || info.size > 128 * 1024) throw new Error("Expected a text file under 128 KiB.");
  return readFile(target, "utf8");
}

const defaults: Config = {
  branch: { template: "{type}/{slug}" },
  commit: { template: "{header}{bodyBlock}{ticketBlock}" },
  pullRequest: {},
  rules: [],
};

const placeholders = /\{([a-zA-Z][a-zA-Z0-9]*)\}/g;

export function unknownToken(template: string, allowed: readonly string[]): string | undefined {
  for (const [, token] of template.matchAll(placeholders)) {
    if (!allowed.includes(token)) return token;
  }
  return undefined;
}

export function render(template: string, values: Record<string, string>): string {
  return template.replace(placeholders, (match, token: string) => Object.hasOwn(values, token) ? values[token] : match);
}

export function parseConfig(source?: string): Config {
  if (source === undefined) return defaults;
  const lines = new LineCounter();
  const document = parseDocument(source, { lineCounter: lines, strict: true, prettyErrors: false });
  const syntax = document.errors[0] ?? document.warnings[0];
  if (syntax) {
    const location = lines.linePos(syntax.pos[0]);
    throw new ConfigError("YAML", location.line - 1, syntax.message, location.col - 1);
  }

  function fail(path: FieldPath, message: string): never {
    let at = [...path];
    let node: unknown = document.getIn(at, true);
    while (!isNode(node) && at.length) {
      at = at.slice(0, -1);
      node = document.getIn(at, true);
    }
    const location = lines.linePos(isNode(node) ? node.range?.[0] ?? 0 : 0);
    throw new ConfigError(path.join(".") || "YAML", location.line - 1, message, location.col - 1);
  }

  function map(value: unknown, path: FieldPath, keys: readonly string[], optional = false): MapValue {
    if (value === undefined && optional) return {};
    if (typeof value !== "object" || value === null || Array.isArray(value)) return fail(path, "Expected a mapping.");
    const record = value as MapValue;
    for (const key of Object.keys(record)) {
      if (!keys.includes(key)) fail([...path, key], "Unknown field.");
    }
    return record;
  }

  function string(value: unknown, path: FieldPath, max = 300): string {
    if (typeof value !== "string" || !value.trim() || value.length > max || value.includes("\0")) {
      return fail(path, `Expected a nonempty string up to ${max} characters.`);
    }
    return value;
  }

  function template(value: unknown, path: FieldPath, allowed: readonly string[], fallback: string): string {
    if (value === undefined) return fallback;
    const text = string(value, path, 4000);
    const token = unknownToken(text, allowed);
    return token ? fail(path, `Unknown template token {${token}}.`) : text;
  }

  function paths(value: unknown, path: FieldPath): string[] {
    if (!Array.isArray(value) || !value.length || value.length > 32) return fail(path, "Expected 1–32 path patterns.");
    return value.map((entry, index) => {
      const pattern = string(entry, [...path, index]);
      return validRelative(pattern) ? pattern : fail([...path, index], "Expected a repository-relative path pattern.");
    });
  }

  let data: unknown;
  try {
    data = document.toJS({ maxAliasCount: 0 });
  } catch {
    return fail([], "YAML aliases are not supported.");
  }
  const root = map(data, [], ["version", "base", "branch", "commit", "pullRequest", "rules"]);
  if (root.version !== 1) fail(["version"], "Expected schema version 1.");
  const base = root.base === undefined ? undefined : string(root.base, ["base"]);
  const branch = map(root.branch, ["branch"], ["pattern", "template"], true);
  const commit = map(root.commit, ["commit"], ["template"], true);
  const pr = map(root.pullRequest, ["pullRequest"], ["template"], true);
  const prTemplate = pr.template === undefined ? undefined : string(pr.template, ["pullRequest", "template"]);
  if (prTemplate && !validRelative(prTemplate)) fail(["pullRequest", "template"], "Expected a repository-relative path.");

  let pattern: RegExp | undefined;
  const patternText = branch.pattern === undefined ? undefined : string(branch.pattern, ["branch", "pattern"], 250);
  if (patternText) {
    try {
      pattern = new RegExp(patternText, "u");
    } catch {
      fail(["branch", "pattern"], "Invalid regular expression.");
    }
  }

  const rules: Rule[] = [];
  if (root.rules !== undefined) {
    if (!Array.isArray(root.rules) || root.rules.length > 100) return fail(["rules"], "Expected a list of up to 100 rules.");
    const ids = new Set(["branch-name"]);
    root.rules.forEach((raw, index) => {
      const path = ["rules", index];
      const kind = (raw as MapValue | undefined)?.kind;
      if (kind !== "checklist" && kind !== "requireAnyChangedPath") fail([...path, "kind"], "Unknown rule kind.");
      const rule = map(raw, path, kind === "checklist"
        ? ["id", "kind", "whenChanged", "text"]
        : ["id", "kind", "whenChanged", "requireChanged", "severity", "message"]);
      const id = string(rule.id, [...path, "id"], 80);
      if (!/^[\w-]+$/.test(id) || ids.has(id)) fail([...path, "id"], "Expected a unique rule ID with letters, digits, '_' or '-'.");
      ids.add(id);
      const whenChanged = paths(rule.whenChanged, [...path, "whenChanged"]);
      if (kind === "checklist") {
        rules.push({ kind, id, whenChanged, text: string(rule.text, [...path, "text"]) });
        return;
      }
      const severity = rule.severity === undefined ? "warning" : rule.severity;
      if (severity !== "info" && severity !== "warning" && severity !== "error") return fail([...path, "severity"], "Expected error, warning or info.");
      rules.push({
        kind: "requireAnyChangedPath", id, whenChanged, severity,
        requireChanged: paths(rule.requireChanged, [...path, "requireChanged"]),
        message: string(rule.message, [...path, "message"]),
      });
    });
  }

  return {
    base, rules,
    branch: { pattern, patternText, template: template(branch.template, ["branch", "template"], branchTokens, defaults.branch.template) },
    commit: { template: template(commit.template, ["commit", "template"], commitTokens, defaults.commit.template) },
    pullRequest: { template: prTemplate },
  };
}

export const exampleConfig = `# Git Workflow Kit
version: 1
# base: origin/main
branch:
  pattern: '^(feat|fix|docs|chore|refactor|test|build|ci|perf|style|revert)/[a-z0-9-]+$'
  template: '{type}/{slug}'
commit:
  template: '{header}{bodyBlock}{ticketBlock}'
# pullRequest:
#   template: '.github/pull_request_template.md'
rules:
  - id: api-docs
    kind: requireAnyChangedPath
    whenChanged: ['src/api/**']
    requireChanged: ['docs/api/**', 'openapi.yml']
    severity: warning
    message: 'Update the API documentation.'
  - id: migration-rollback
    kind: checklist
    whenChanged: ['db/migrations/**']
    text: 'Describe the rollback plan.'
`;
