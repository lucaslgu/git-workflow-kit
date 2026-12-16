# MVP VSIX

- **AC1 — Context.** Work in a trusted desktop workspace. A Source Control
  action uses its Git repository. With multiple repos and no explicit context,
  the palette asks which to use. Resolve an override first, then configured
  base, default local remote ref, or a ref selected by the user.
- **AC2 — Preflight.** Compare the merge base with a pinned HEAD. Ignore
  staged and unstaged content for PR rules. Validate branch name, jointly changed
  paths and path-triggered checklist. Both ends of a rename trigger rules.
  Deleted paths cannot satisfy a required change. Report missing refs, shallow
  history and a changed snapshot clearly. Never fetch or push.
- **AC3 — Configuration.** Read a version-1 YAML file with source diagnostics,
  validate keys, rules and supported tokens, and contain template reads within
  the repository. Work without a config. Create an example on command without
  overwriting any existing file.
- **AC4 — Review.** Show diagnostics on matching committed content with
  trustworthy line positions. Include remaining findings, explicit base/HEAD
  and changed paths in an editable Markdown draft with unchecked review tasks.
- **AC5 — Assistants.** Suggest and copy a valid ref name. Compose and preview
  a deterministic commit message. Confirm replacement of a nonempty SCM box,
  target only the selected repo, and provide a copy fallback.
- **AC6 — Distribution.** Deliver an offline-installable, unpublished VSIX
  with English and Brazilian Portuguese strings, documentation and a test
  fixture. List positively verified environments and verification gaps.
