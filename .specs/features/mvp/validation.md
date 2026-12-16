# Independent MVP validation

**Date** 2026-12-16
**Spec** `.specs/features/mvp/spec.md`
**Reviewed baseline** `0794c44`, `9ce1b8c`, `4c61f9b`
**Reviewed correction** `1696024`

**Final code verdict: pass.** The correction closes AC4. The isolated
desktop smoke against the rebuilt package is a separate delivery gate.

## Baseline verdict

The foundation, core and desktop editor tasks produced their intended
artifacts. One output requirement still fails at the reviewed baseline.
The Markdown draft omits pinned references and remaining findings. The
implementation writes them to Output.

| Criterion | Observed outcome and evidence | Status |
| --- | --- | --- |
| AC1. Trusted context and base priority | A supplemental mock-host assertion observed zero repository probes in a restricted workspace and the comparison order `explicit, configured, origin/main, selected`. The repository test verifies the default remote ref at `test/git.test.cjs:50`. The editor test verifies contextual PR operation and multi-root SCM selection at `test/editor.test.cjs:125` and `:157–159`. | Pass for desktop API contract. Live SCM toolbar and restricted mode remain manual checks. |
| AC2. Pinned preflight | `test/git.test.cjs:52–65` asserts the base, HEAD, merge base, only the expected rename, exact line and snapshot invalidation. `:70–76` asserts no HEAD, invalid base and no common ancestor errors. `test/core.test.cjs:47–53` asserts branch, both rename paths, deleted requirement and checklist outcomes. `src/git.ts:30–38, 129–143` uses local argument-vector commands for the exercised comparison. | Pass. Real shallow-clone boundary has the same error path and was not exercised separately. |
| AC3. Validated local configuration | `test/core.test.cjs:27–36` asserts defaults, bad version and field coordinates, unsupported tokens, aliases, path restrictions and invalid regex. `test/git.test.cjs:84–88` asserts a local template reads and traversal or an escaping symlink fails. `test/editor.test.cjs:165–169` asserts existing config content survives a second create request. | Pass. |
| AC4. Draft and precise diagnostics | `test/editor.test.cjs:127–142` asserts the precise diagnostic row, unchecked item, editable copied text and fallback when content is dirty. `test/core.test.cjs:75–78` asserts the changed path and checklist in Markdown. `src/extension.ts:162–179` and `src/workflow.ts:82–99` show pinned references and remaining findings are omitted from the draft. | Needs fix. |
| AC5. Branch and commit assistants | `test/core.test.cjs:58–63` asserts deterministic suggestions and formatting. `test/editor.test.cjs:158–164` asserts cancel and replace behavior on the selected SCM box, preservation of the other repository and copying a valid branch. A supplemental mock-host assertion copied `fix: Fix fallback` with no native SCM input available. | Pass for desktop API contract. |
| AC6. Local VSIX | ZIP integrity passed. The archive contains the manifest, JavaScript, README, license and both locale catalogues. The implementation owner independently reported successful isolated installation and two command tests using the installed extension. `test/desktop/host.cjs:11–26` defines the desktop smoke assertions for version, draft, checklist and the precise diagnostic. | Install and command probes passed. Full desktop GUI smoke and end-user UAT are separate evidence. |

## Gates and discrimination sensor

- The implementation owner recorded nine passing tests with zero failures and
  zero skips, a production dependency audit with zero findings, and a 608 KiB
  VSIX packaged with `vsce`. ZIP integrity and Git whitespace checks passed
  independently.
- A supplemental scratch-only editor contract check passed. It exercised
  restricted workspace behavior, base precedence, operation without a config
  and commit copy fallback.
- Three single-fault mutations ran against the baseline compiled workflow in
  a disposable directory:

| Mutation | Result |
| --- | --- |
| Ignore a renamed file's previous path at `src/workflow.ts:37` | Killed by the exact findings assertion in `test/core.test.cjs:47`. |
| Let a deletion satisfy a required path at `src/workflow.ts:44` | Killed by the exact findings assertion in `test/core.test.cjs:47`. |
| Mark generated checklist items as checked at `src/workflow.ts:91` | Killed by the unchecked-item assertion in `test/core.test.cjs:78`. |

## Fix and retest

Commit `1696024` passes the pinned references and all findings to the draft
at `src/extension.ts:165`. The renderer writes them at
`src/workflow.ts:107–116`. The editor contract asserts the exact base SHA,
HEAD SHA and warning with path at `test/editor.test.cjs:134–136`. The
installed-package test now also asserts the preflight fields and the known
warning at `test/desktop/host.cjs:21–23`.

The independent baseline build and test gate passed 9 of 9. The independent
scratch build and focused gate for the correction passed 6 of 6. The
implementation owner reran the complete test suite against the correction
and reported 9 of 9 passing. Three supplemental scratch mutations were
killed by the editor contract. They removed the preflight section,
substituted the base SHA for HEAD, and removed the findings.

Scope and design review passed. The change stays in the editor and
renderer, uses the pinned data already held by the review and has no new
Git side effects. The draft is the acceptance surface for draft content.
Output channel assertions alone cannot prove what will be copied.

Other observations are coverage boundaries. Physical Windows and Linux VS
Code sessions and Portuguese rendering in a physical editor were not
verified in this pass. User acceptance will use the unpublished VSIX.

## Final desktop evidence

PASS on macOS x64 with VS Code 1.90.2. The official VSIX was installed
into an isolated profile and the Extension Host test exited 0. The test
opened the demo, ran Prepare Pull Request, verified the `api-docs`
finding at line 2, and confirmed the unchecked rollback item, pinned
base and HEAD, and finding in the editable draft.

Tested VSIX SHA-256:
`643257f19eb3f81c145582f1a1f267f83c80cbda6a29a8cacc4a6d06e1456006`.
Windows, Linux and a physical Portuguese editor session remain untested.
