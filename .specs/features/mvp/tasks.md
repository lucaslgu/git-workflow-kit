# Implementation

Assume a local, unpublished repository and VS Code desktop. The approved
product plan defines the first release. Hooks, pipelines and backport are
scheduled for later phases.

1. **Foundation** — manifest, localization metadata, TypeScript build, license
   and spec. Gate: compile and inspect VSIX tooling.
2. **Core** — Git adapter, config validation, three checks, rendering and
   focused tests for AC2–AC5. Gate: build and test with real Git repositories.
3. **Editor and delivery** — SCM integration, commands, diagnostics, first-use
   example, README and packaging. Gate: pass editor contract tests and
   install/test an isolated desktop host if available. Verify the VSIX contents.

The core accepts immutable Git observations and never imports VS Code. The
editor adapter selects the repo and ref, coordinates cancellation, and owns
all presentation. Runtime dependencies are limited to YAML and glob matching.
