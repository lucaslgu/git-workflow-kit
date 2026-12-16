# Git Workflow Kit

Prepare a pull request in VS Code using the Git repository and its own rules.
Review what changed, resolve findings and edit the resulting Markdown draft.
Everything runs locally.

## Try the VSIX

1. In VS Code, open the Command Palette and run **Extensions: Install from
   VSIX**. Select the package provided for this build.
2. Open the Git repository you want to review. Use a branch with committed
   changes and a local base branch or remote-tracking ref.
3. Run **Git Workflow Kit: Prepare Pull Request** or select the checklist icon
   in **Source Control**. Choose a local base when prompted.
4. Review **Problems** and **Output → Git Workflow Kit**. Edit the draft and
   use **Copy Pull Request Draft** to copy the current editor text.

The Portuguese command is **Git Workflow Kit: Preparar PR**. English and
Brazilian Portuguese follow the VS Code display language.

## Commands

| Command | Result |
| --- | --- |
| Prepare Pull Request | Compare the merge base with the branch's current commit. Show findings and open an editable Markdown document. |
| Prepare Pull Request with a Different Base | Pick a local branch, remote-tracking ref, tag or commit for this review. |
| Prepare Commit | Compose a message and open a preview. Copy it or explicitly fill the selected repository's Source Control input. |
| Suggest Branch Name | Choose a type, enter a summary and copy a validated branch name. |
| Create Example Configuration | Write a starter `.git-workflow.yml` to the selected repository and open it. Keep an existing file. |
| Copy Pull Request Draft | Copy the edited draft that is active in the editor. |

The review covers committed changes on the selected branch. The draft includes
the compared commits and findings. The Output channel indicates when
uncommitted changes are outside that comparison. Findings with a reliable position appear in
**Problems**. The Output channel also lists findings with no matching editor
location, for example a removed file or a locally edited line.

## Configure a repository

Create `.git-workflow.yml` in the repository root with **Create Example
Configuration**. The extension also works with its built-in defaults.

```yaml
version: 1
base: main
branch:
  pattern: '^(feat|fix|docs|chore)/[a-z0-9-]+$'
  template: '{type}/{slug}'
commit:
  template: '{header}{bodyBlock}{ticketBlock}'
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

- Omit `base` to use the locally known default branch of a configured remote,
  or choose a ref on demand. Comparisons use existing refs and objects.
- Use repository-relative patterns with forward slashes. `*`, `**`, `?`
  and character classes match paths. Renames can trigger a rule from either
  path. A deleted file cannot fulfill a required change.
- Optional branch tokens are `{type}`, `{slug}` and `{ticket}`.
  Commit templates can use `{header}`, `{type}`, `{summary}`, `{scope}`,
  `{body}`, `{ticket}`, `{bodyBlock}` and `{ticketBlock}`.
- Set `pullRequest.template` to a repository-relative Markdown file. It can
  contain `{title}`, `{branch}`, `{base}`, `{changes}` and
  `{checklist}`. A template can also be plain Markdown.

## Preview scope

The first VSIX implements local branch and commit assistants, PR preflight
and a Markdown draft. Hook troubleshooting, CI reports and backport planning
are planned for later versions.

Requirements are VS Code desktop 1.90 or newer, Git available on PATH and a
trusted local workspace. The extension leaves stage, commit, fetch and push
in the native Git workflow. An unavailable Git input box falls back to copy.

## Development

Use Node.js 20 or 22+ and run `npm ci`, `npm test`, and
`npm run package:vsix`. Run `node examples/create-demo.cjs <new-folder>`
to prepare a local repository that triggers one finding and one review item.
The demo requires no remotes or Git credentials.

Parts of the Source Control integration and Git runner are adapted from the
MIT-licensed Git ProLinter by Lucas Ribeiro. See `LICENSE`.

## Review findings and ask your assistant

Open **Source Control → Pull Request Review** after preparing a pull request.
The view shows the source branch, base, changed file count, findings and
checklist. Select the summary to open **Problems** or the draft row to open
the editable Markdown.

Select a finding in **Pull Request Review** or choose **Review Prompt in
Chat** from its Quick Fix menu. In the integrated VS Code Chat, the rule,
finding text and repository-relative file appear as a draft. Review the
text and send it yourself. The action fills the current chat input, so
save or send an existing draft first.

Choose **Copy AI Prompt** to use a separate assistant panel. The extension
also copies the prompt if the integrated Chat command is missing or fails.
If the integrated view opens a setup screen, use the copy action.

Enable **Git Workflow Kit: Auto Refresh** to update findings in the background
after committing or switching branches. Run **Prepare Pull Request** once to
choose the base. Select **Generate PR draft** for a new draft after a refresh.
