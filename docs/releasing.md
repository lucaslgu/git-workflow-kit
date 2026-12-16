# Release the extension

The intended public source repository is
`https://github.com/lucaslgu/git-workflow-kit`. The extension ID is
`lucaslgu.git-workflow-kit`. Confirm the publisher ID in the Marketplace
portal before uploading. If a different publisher or repository is needed,
update the manifest and documentation, then build a fresh VSIX.

## Prepare the GitHub release

1. Create an empty public repository under the intended owner. Import the
   source bundle into a fresh checkout if needed. Configure `origin` to point
   at the GitHub repository when you are ready to publish the source.
2. Confirm that `package.json`, `package-lock.json`, and the first versioned
   section of `CHANGELOG.md` agree. Run `npm ci --ignore-scripts` and
   `npm test`.
3. Push `main` and the annotated `v0.2.2` tag for this release. Run the
   **Package and release** workflow from `main` with that tag. Leave
   **Publish the verified VSIX to Visual Studio Marketplace** unchecked to
   generate a package for review.
4. Download the workflow artifact. It contains the VSIX, `RELEASE-NOTES.md`,
   and `SHA256SUMS`. Install the VSIX in VS Code and verify it against the
   demo. Verify that the screenshots load from the public repository at
   the release commit.
5. Create a GitHub Release draft for the existing tag. Paste the generated
   release notes and attach the VSIX and checksums. Review it before making
   the release public.

See [Git tags](https://git-scm.com/docs/git-tag) and
[GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository).

## Publish to Visual Studio Marketplace

For a manual first upload, sign in to the
[Marketplace publisher portal](https://marketplace.visualstudio.com/manage),
open the verified publisher, and upload the VSIX you tested. Check the
listing, screenshots, release version, and installability in VS Code after
the listing appears.

To publish through GitHub Actions, create a Marketplace **Trusted Publishing**
policy matching the GitHub owner, repo, workflow `release.yml`, and environment
`marketplace`. Configure the GitHub environment rules for manual reviewer
approval where available. Dispatch **Package and release** from `main` with
the tag and the publication toggle selected. After tests, packaging, and
environment checks pass, the job validates the checksum and uploads that
VSIX using OIDC. Regular pushes, PRs, and tag pushes run without a
Marketplace upload. [Microsoft publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)

## Package locally

Run this from the repository root. Use the full commit ID that will be
reachable from the public remote so the listing's screenshot URLs are pinned.

```sh
npm ci --ignore-scripts
npm test
npm run package:vsix -- --githubBranch "$(git rev-parse HEAD)" --out git-workflow-kit-0.2.2.vsix
python3 scripts/verify-vsix.py git-workflow-kit-0.2.2.vsix
node scripts/release-notes.cjs > RELEASE-NOTES.md
```

Install the VSIX using **Extensions: Install from VSIX**. The desktop smoke
test in `test/desktop` checks an installed package against the demo. Run it
in an isolated profile using the
[VS Code extension test launcher](https://code.visualstudio.com/api/working-with-extensions/testing-extension).
