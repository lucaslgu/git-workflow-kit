# Git Workflow Kit

## Instalar e preparar o primeiro PR

1. Abra **Extensões** e procure **Git Workflow Kit**. Para um arquivo local,
   execute **Extensions: Install from VSIX** e selecione o pacote.
2. Abra um repositório Git confiável no VS Code desktop. Para usar a
   demonstração, rode este comando do diretório do código-fonte, com Node.js
   24 e Git disponíveis.

   ```sh
   node examples/create-demo.cjs ../git-workflow-kit-demo
   code ../git-workflow-kit-demo
   ```

3. Na branch `fix/customer-api`, execute **Git Workflow Kit: Preparar PR**.
   O exemplo compara com `main`.
4. Em **Source Control → Revisão de PR**, confira os dois arquivos alterados,
   o aviso da API e a tarefa de rollback.
5. Abra **Problemas**. O aviso aponta para `src/api/customers.ts`, linha 2.
   No rascunho Markdown, confira os commits comparados e o checklist.

![Revisão de PR, rascunho Markdown e Problemas no VS Code](revisao-de-pr.png)

## Revisar o prompt no Chat

Abra **Correção Rápida** sobre o aviso ou selecione o aviso em **Revisão de
PR**. Use **Revisar prompt no Chat** para preencher o campo do Chat integrado
com a regra, o aviso e o caminho. Revise o texto e envie quando quiser.
Guarde um rascunho anterior antes de usar a ação, pois ela preenche o campo
atual.

Use **Copiar prompt para IA** para colar o texto em assistentes com painel
próprio. A ação de revisão cai para a área de transferência se o comando do
Chat estiver ausente ou falhar.

![Aviso em customers.ts com opção de Correção Rápida no editor e no painel Problemas](prompt-de-ia.png)

## Automatizar a atualização

1. Adicione a [configuração de Auto Refresh](../examples/vscode/settings.json)
   às configurações do workspace.
2. Execute **Preparar PR** uma vez para escolher a base.
3. Em uma cópia da demonstração, atualize `docs/api/customers.md` e faça um
   commit local. O aviso de documentação desaparece na próxima atualização.
   A tarefa de rollback continua no checklist.
4. Selecione **Gerar rascunho do PR** para abrir a versão atualizada.

Use o [atalho opcional](../examples/vscode/keybindings.json) nas suas
configurações de teclado. Veja também o [exemplo completo de regras](../examples/git-workflow.yml),
o [guia de Git](git-workflow.md) e o [changelog](../CHANGELOG.md).
