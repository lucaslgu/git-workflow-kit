# Git Workflow Kit

Prepare a pull request in VS Code. Review branch changes against repository
rules, fix the findings, and draft the PR description in Markdown.

[Guia em português](docs/guia-de-teste.md) · [Changelog](CHANGELOG.md) ·
[Contributing](CONTRIBUTING.md)

![Pull Request Review in Source Control alongside the Markdown draft and the Problems panel](docs/revisao-de-pr.png)

## Get started

Use VS Code desktop 1.90 or newer, Git on PATH, and a trusted Git workspace.

1. Search **Git Workflow Kit** in VS Code **Extensions**. For a release file,
   run **Extensions: Install from VSIX** and select the downloaded package.
2. Open a repository with at least one commit. Run **Git Workflow Kit: Prepare
   Pull Request** from the Command Palette or the **Source Control** toolbar.
3. Choose a local base if prompted. Inspect **Pull Request Review** for the
   branch, base, finding count, checklist, and draft.
4. Open **Problems** to jump to a finding with a verified source location.
   Check **Output → Git Workflow Kit** for findings without one.
5. Edit the Markdown draft. With it open, run **Copy Pull Request Draft**.

In Brazilian Portuguese, use **Git Workflow Kit: Preparar PR**. The interface
follows the VS Code display language.

### Try the demo

With Node.js 24 and Git available, run this from a checkout of the source
repository. Give the script a path to a new directory.

```sh
node examples/create-demo.cjs ../git-workflow-kit-demo
code ../git-workflow-kit-demo
```

Run **Prepare Pull Request** from the demo's `fix/customer-api` branch. Base
`main` produces an API documentation warning in `src/api/customers.ts` at line
2 and an unchecked rollback item in the PR draft. The demo uses local commits.

## Review a finding with your assistant

Open **Quick Fix** on a Git Workflow Kit diagnostic and choose **Review Prompt
in Chat**, or select its row in **Pull Request Review**. The integrated VS Code
Chat receives an editable draft with the rule, message, and relative path.
Review the text and send it yourself. Save any existing text in the current
Chat input before choosing the action.

Use **Copy AI Prompt** for assistants with their own panels. The extension
copies the prompt if the integrated Chat command is missing or fails. If Chat
opens a setup screen, use **Copy AI Prompt** from the diagnostic.

![API documentation diagnostic on the changed line, with Quick Fix available in the editor and Problems](docs/prompt-de-ia.png)

## Configure the rules

Run **Create Example Configuration** or add `.git-workflow.yml` to the repo
root. Without a configuration file, the extension opens a draft using defaults.

```yaml
version: 1
base: main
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
```

Use the [complete configuration example](examples/git-workflow.yml) with the
[sample PR template](examples/pull-request-template.md). Save the template as
`docs/pull-request-template.md` when using the example as written. See the
[configuration reference](docs/configuration.md) for placeholders and matching.

### Automate in VS Code

Enable `gitWorkflowKit.autoRefresh` in workspace settings and run **Prepare Pull
Request** once. The extension refreshes findings when the branch or commit
changes. It leaves the editor in place. Choose **Generate PR draft** for a
fresh copy after a refresh.

Use the [workspace settings example](examples/vscode/settings.json) and the
[optional keyboard shortcut](examples/vscode/keybindings.json). Copy the setting
into `.vscode/settings.json` and add the shortcut to your user keybindings.

## Commands

| Command | Action |
| --- | --- |
| **Prepare Pull Request** | Compare the merge base with the current commit, show findings, and open a Markdown draft. |
| **Prepare Pull Request with a Different Base** | Select a local branch, remote-tracking ref, tag, or commit for this review. |
| **Prepare Commit** | Preview a commit message, then copy it or fill the selected repository's Source Control input. |
| **Suggest Branch Name** | Generate and validate a branch name from a type and a summary. |
| **Create Example Configuration** | Create a starter configuration when the repository has none. |
| **Copy Pull Request Draft** | Copy the Markdown draft currently open in the editor. |

## Git behavior and privacy

Preflight reads committed branch changes. Review the base, HEAD, and merge
base in **Output → Git Workflow Kit**. Staged and unstaged edits stay outside
that comparison. Base selection uses local refs. Fetch, stage, commit, push,
and PR creation stay with your normal Git workflow.

The extension processes findings locally and adds no telemetry. Chat handoff
places text in the input for your review. Sending it is a separate action in
your assistant. See the [Git workflow guide](docs/git-workflow.md) for local
comparison and troubleshooting commands.

## Development and releases

Run `npm ci --ignore-scripts`, `npm test`, and `npm run package:vsix` with
Node.js 24. Open the repository in VS Code and press **F5** to launch the
Extension Development Host. See [contributing](CONTRIBUTING.md) and the
[release procedure](docs/releasing.md).

Parts of the Source Control integration and Git runner are adapted from the
MIT-licensed Git ProLinter by Lucas Ribeiro. The project uses the [MIT license](LICENSE).
