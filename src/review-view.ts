import * as vscode from "vscode";
import { basename } from "node:path";
import type { ReviewSnapshot } from "./git";
import type { Finding } from "./workflow";

export const reviewViewId = "gitWorkflowKit.review";
export const copyPromptCommand = "gitWorkflowKit.copyFindingPrompt";

export interface Review {
  root: string;
  snapshot: ReviewSnapshot;
  findings: Finding[];
  checklist: string[];
  draft?: vscode.Uri;
}

export function createReviewView(portuguese: boolean) {
  const changed = new vscode.EventEmitter<void>();
  const reviews = new Map<string, Review>();
  const provider: vscode.TreeDataProvider<vscode.TreeItem> = {
    onDidChangeTreeData: changed.event,
    getChildren: () => Array.from(reviews.values()).reverse().flatMap(review => {
      const { root, snapshot, findings, checklist, draft } = review;
      const label = (english: string, pt: string) => portuguese ? pt : english;
      const command = (title: string, id: string, ...args: unknown[]) => ({ title, command: id, arguments: args });
      const heading = new vscode.TreeItem(`${basename(root)} · ${snapshot.branch ?? snapshot.headSha.slice(0, 8)}`);
      heading.description = `→ ${snapshot.base}`;
      heading.iconPath = new vscode.ThemeIcon("git-pull-request");
      heading.tooltip = root;
      const summary = new vscode.TreeItem(portuguese
        ? `${findings.length} avisos · ${checklist.length} itens de revisão`
        : `${findings.length} findings · ${checklist.length} checklist items`);
      summary.iconPath = new vscode.ThemeIcon(findings.length ? "warning" : "pass");
      summary.description = portuguese ? `${snapshot.changes.length} arquivos` : `${snapshot.changes.length} files`;
      summary.command = command(label("Open Problems", "Abrir Problemas"), "workbench.action.problems.focus");
      const draftLink = new vscode.TreeItem(draft
        ? label("Open PR draft", "Abrir rascunho do PR") : label("Generate PR draft", "Gerar rascunho do PR"));
      draftLink.iconPath = new vscode.ThemeIcon("markdown");
      draftLink.command = draft
        ? command(draftLink.label as string, "vscode.open", draft)
        : command(draftLink.label as string, "gitWorkflowKit.preparePr", { rootUri: vscode.Uri.file(root) });
      const items = findings.map(finding => {
        const item = new vscode.TreeItem(finding.message);
        item.description = finding.evidence?.path ?? finding.id;
        item.tooltip = label("Copy prompt for your AI assistant", "Copiar prompt para seu assistente de IA");
        item.iconPath = new vscode.ThemeIcon(finding.severity === "info" ? "info" : finding.severity);
        item.command = command(label("Copy AI Prompt", "Copiar prompt para IA"), copyPromptCommand, finding);
        return item;
      });
      const checks = checklist.map(text => {
        const item = new vscode.TreeItem(text);
        item.iconPath = new vscode.ThemeIcon("circle-outline");
        item.description = label("Review", "Revisar");
        return item;
      });
      return [heading, summary, draftLink, ...items, ...checks];
    }),
    getTreeItem: item => item,
  };
  return {
    provider,
    changed,
    update(review: Review) {
      reviews.set(review.root, review);
      changed.fire();
    },
    closeDraft(uri: vscode.Uri) {
      for (const review of reviews.values()) {
        if (review.draft?.toString() === uri.toString()) {
          review.draft = undefined;
          changed.fire();
        }
      }
    },
  };
}
