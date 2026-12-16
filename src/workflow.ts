import { Minimatch } from "minimatch";
import { Config, Severity, prTokens, render, unknownToken } from "./config";
import { Change } from "./git";

export interface Labels {
  changes: string;
  checklist: string;
  summary: string;
  summaryHint: string;
  noChanges: string;
  preflight: string;
  comparedBase: string;
  analyzedHead: string;
  branchMismatch: (branch: string, pattern: string) => string;
}

export const english: Labels = {
  changes: "Changes",
  checklist: "Review checklist",
  summary: "Summary",
  summaryHint: "Describe why this change is needed.",
  noChanges: "The selected comparison has no changes.",
  preflight: "Preflight",
  comparedBase: "Compared base",
  analyzedHead: "Analyzed HEAD",
  branchMismatch: (branch, pattern) => `Branch ${branch} does not match ${pattern}.`,
};

export interface Finding { id: string; severity: Severity; message: string; evidence?: Change }

export function evaluate(config: Config, branch: string | undefined, changes: Change[], labels: Labels) {
  const findings: Finding[] = [];
  const checklist: string[] = [];
  if (branch && config.branch.pattern && !config.branch.pattern.test(branch)) {
    findings.push({ id: "branch-name", severity: "warning", message: labels.branchMismatch(branch, config.branch.patternText ?? config.branch.pattern.source) });
  }
  const compile = (patterns: string[]) => patterns.map(pattern => new Minimatch(pattern, {
    dot: true, nocomment: true, nonegate: true, nobrace: true, noext: true, platform: "linux",
  }));
  const matches = (patterns: Minimatch[], path: string) => patterns.some(pattern => pattern.match(path));
  for (const rule of config.rules) {
    const triggers = compile(rule.whenChanged);
    const evidence = changes.find(file => matches(triggers, file.path) || (file.previous && matches(triggers, file.previous)));
    if (!evidence) continue;
    if (rule.kind === "checklist") {
      checklist.push(rule.text);
      continue;
    }
    const required = compile(rule.requireChanged);
    if (!changes.some(file => !file.status.startsWith("D") && matches(required, file.path))) {
      findings.push({ id: rule.id, severity: rule.severity, message: rule.message, evidence });
    }
  }
  return { findings, checklist };
}

function oneLine(text: string) {
  return text.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}

export function suggestBranch(config: Config, input: { type: string; summary: string; ticket: string }): string {
  const slug = input.summary.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) throw new Error("Enter a summary with letters or digits to generate a slug.");
  return render(config.branch.template, { type: input.type, slug, ticket: input.ticket.toLowerCase() }).trim();
}

export function composeCommit(config: Config, input: { type: string; summary: string; scope: string; ticket: string; body: string }): string {
  const summary = oneLine(input.summary);
  const scope = oneLine(input.scope);
  const ticket = oneLine(input.ticket);
  const body = input.body.trim();
  const header = `${input.type}${scope ? `(${scope})` : ""}: ${summary}`;
  return render(config.commit.template, {
    type: input.type, summary, scope, ticket, body, header,
    bodyBlock: body ? `\n\n${body}` : "",
    ticketBlock: ticket ? `\n\nRefs: ${ticket}` : "",
  }).trim();
}

export function describeChange(file: Change): string {
  const path = oneLine(file.path);
  return `${file.status} ${file.previous ? oneLine(file.previous) + " → " : ""}${path}`;
}

const backtick = String.fromCharCode(96);

export function draftPr(input: {
  title: string; branch: string; base: string; changes: Change[]; checklist: string[]; template?: string;
  preflight?: { baseSha: string; headSha: string; findings: Finding[] };
}, labels: Labels): string {
  const template = input.template ?? `## ${labels.summary}\n\n${labels.summaryHint}`;
  const token = unknownToken(template, prTokens);
  if (token) throw new Error(`Unknown pull request template token {${token}}.`);
  const changes = input.changes.length
    ? input.changes.map(file => `- ${backtick}${describeChange(file).replaceAll(backtick, "'")}${backtick}`).join("\n")
    : labels.noChanges;
  const checklist = input.checklist.map(item => `- [ ] ${oneLine(item)}`).join("\n");
  const title = oneLine(input.title);
  const chunks = [
    `# ${title}`,
    render(template, { title, branch: input.branch, base: input.base, changes, checklist }).trim(),
  ];
  if (!template.includes("{changes}")) chunks.push(`## ${labels.changes}\n\n${changes}`);
  if (checklist && !template.includes("{checklist}")) chunks.push(`## ${labels.checklist}\n\n${checklist}`);
  if (input.preflight) {
    const { baseSha, headSha, findings } = input.preflight;
    const details = [
      `- ${labels.comparedBase}: ${oneLine(input.base)} (${backtick}${baseSha}${backtick})`,
      `- ${labels.analyzedHead}: ${backtick}${headSha}${backtick}`,
    ];
    for (const finding of findings) {
      const file = finding.evidence && oneLine(finding.evidence.path).replaceAll(backtick, "'");
      details.push(`- [${finding.severity}] ${finding.id}: ${oneLine(finding.message)}${file ? ` (${backtick}${file}${backtick})` : ""}`);
    }
    chunks.push(`## ${labels.preflight}\n\n${details.join("\n")}`);
  }
  return chunks.filter(Boolean).join("\n\n") + "\n";
}
