# Git workflow

The pull request review compares the tree at the common ancestor of the
selected base and HEAD with the current commit. This keeps commits that
only exist on the target branch out of the review. The extension uses local
objects and reports the exact base and HEAD IDs used.

## Reproduce the review

From the repository root, replace `origin/main` with the base shown by the
extension. These commands read local data.

```sh
git status --short --branch
git rev-parse --verify HEAD
git merge-base origin/main HEAD
git diff --name-status --find-renames origin/main...HEAD
```

Use `git diff --cached` to inspect what is staged for the next commit and
`git diff` to inspect unstaged tracked changes. Commit intended changes before
running **Prepare Pull Request** if you want them included in the review.
Only run `git fetch origin` if you want to update local tracking refs from
that remote.

If a clone lacks the objects needed to find a shared ancestor, choose an
available local base or fetch more history. In a detached HEAD, the review
uses the commit ID and skips the branch-name check. Deleted files and files
whose working copy differs from the analyzed revision can still appear in
the summary.

See [Git diff](https://git-scm.com/docs/git-diff),
[Git merge-base](https://git-scm.com/docs/git-merge-base), and
[Git revisions](https://git-scm.com/docs/gitrevisions).
