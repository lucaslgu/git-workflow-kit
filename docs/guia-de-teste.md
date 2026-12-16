# Git Workflow Kit 0.2.0

## Preparar o PR

1. Instale o VSIX com **Extensions: Install from VSIX** na Paleta de Comandos.
2. Abra a demonstração na branch `fix/customer-api` e execute **Git Workflow
   Kit: Preparar PR**.
3. Em **Source Control → Revisão de PR**, confira a base `main`, os dois
   arquivos, o aviso da API e a tarefa de rollback.
4. Abra **Problemas** e selecione o aviso em `src/api/customers.ts`, linha 2.
   No rascunho, confira os commits comparados e o checklist.

![VS Code com a revisão do PR, o rascunho e o painel Problemas](revisao-de-pr.png)

## Copiar um prompt para o assistente

1. Abra **Correção Rápida** no aviso ou selecione o aviso em **Revisão de PR**.
2. Use **Copiar prompt para IA**. O texto inclui a regra, o aviso e o caminho.
3. Cole o texto no chat do assistente que você usa, revise e envie pelo chat.
   **Abrir Chat** aparece quando o VS Code oferece o comando correspondente.

![Aviso na linha 2 de customers.ts com a lâmpada de Correção Rápida](prompt-de-ia.png)

## Testar a atualização automática

1. Ative **Git Workflow Kit: Auto Refresh** nas configurações do workspace.
2. Execute **Preparar PR** uma vez para definir a base.
3. Em uma cópia da demonstração, atualize `docs/api/customers.md` e faça um
   commit local.
4. Abra **Revisão de PR**. O aviso de documentação deve desaparecer. A tarefa
   de rollback continua no checklist. Gere um novo rascunho para revisá-lo.
