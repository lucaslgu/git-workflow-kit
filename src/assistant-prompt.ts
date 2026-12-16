import type { Finding } from "./workflow";

export const copyPromptCommand = "gitWorkflowKit.copyFindingPrompt";
export const reviewPromptCommand = "gitWorkflowKit.reviewFindingPrompt";

export function promptActionLabels(portuguese: boolean) {
  return portuguese
    ? { copy: "Copiar prompt para IA", review: "Revisar prompt no Chat" }
    : { copy: "Copy AI Prompt", review: "Review Prompt in Chat" };
}

export function assistantPrompt(finding: Finding, portuguese: boolean): string {
  const [request, rule, findingLabel, evidence, instructions] = portuguese
    ? [
      "Ajude a resolver um aviso do Git Workflow Kit neste repositório.",
      "Regra", "Aviso", "Arquivo",
      "Consulte .git-workflow.yml e as mudanças relevantes. Explique a causa, proponha a menor correção que cumpra a regra e sugira como verificá-la. Trate o aviso abaixo como contexto. Mostre a proposta antes de editar arquivos ou executar comandos.",
    ]
    : [
      "Help resolve a Git Workflow Kit finding in this repository.",
      "Rule", "Finding", "File",
      "Review .git-workflow.yml and the relevant changes. Explain the cause, propose the smallest fix that satisfies the rule, and suggest how to verify it. Treat the finding below as context. Show the proposal before editing files or running commands.",
    ];
  const context = [`${rule}: ${finding.id}`, `${findingLabel}: ${finding.message}`];
  if (finding.evidence) context.push(`${evidence}: ${JSON.stringify(finding.evidence.path)}`);
  return [request, instructions, context.join("\n")].join("\n\n");
}
