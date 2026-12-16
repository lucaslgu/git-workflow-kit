# Configuration reference

Save the configuration as `.git-workflow.yml` in the repository root. The
[complete example](../examples/git-workflow.yml) uses version 1. Copy its
[sample Markdown template](../examples/pull-request-template.md) into
`docs/pull-request-template.md` or change `pullRequest.template` to a file in
your repository.

| Key | Behavior |
| --- | --- |
| `version` | Required in a configuration file. Set it to `1`. |
| `base` | Local Git ref. The known default remote ref is used when available and no base is configured. |
| `branch.pattern` | Optional JavaScript regular expression for the branch name. |
| `branch.template` | Defaults to `{type}/{slug}`. Also supports `{ticket}`. |
| `commit.template` | Defaults to `{header}{bodyBlock}{ticketBlock}`. Individual fields include `{type}`, `{summary}`, `{scope}`, `{body}`, and `{ticket}`. |
| `pullRequest.template` | Relative path to a Markdown file. Supports `{title}`, `{branch}`, `{base}`, `{changes}`, and `{checklist}`. |
| `rules` | Optional list of rules with unique IDs. |

A `requireAnyChangedPath` rule emits a finding when a path matches
`whenChanged` and no destination path matches `requireChanged`. Set
`severity` to `warning`, `error`, or `info`. A `checklist` rule adds an
unchecked Markdown item when a path matches `whenChanged`.

Path patterns are relative to the repo and use forward slashes.
`*`, `**`, `?`, and character classes work on those paths.
Either side of a rename can trigger a rule. The destination satisfies a
required-path rule. A deleted path cannot satisfy it.

`gitWorkflowKit.autoRefresh` is a VS Code setting scoped to the workspace
folder. It starts observing a repository after the first manual review.
Updates follow commits and branch switches. Generate a fresh draft to copy
the updated results.
