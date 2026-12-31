# Spec: architecture review fixes

Feature 013 (not in docs/product.md: it adds no product feature). It fixes the findings of
[REVIEW.md](../../REVIEW.md), which gives the problem, place and "done when" of each one.

## Behaviour that changes for the user

- **FR-001** A run that sees the worktree change keeps every change, fails, and names the changed files (1).
- **FR-002** Commit and push commits only what the preview showed. Otherwise nothing is committed and the
  dialog shows the new diff (2). A preview of a commit that waits to be pushed shows that commit.
- **FR-003** An operation that writes to a worktree is refused while another one works on it (4).
- **FR-004** One running run per PR, across processes; at most three runs at once (5, 11).
- **FR-005** The quick check runs in the background and the panel shows when it ends (9).
- **FR-006** After a fetch, clean worktrees of ended PRs are removed. A worktree with changes or with a
  commit that is not pushed stays (10).
- **FR-007** The Jira copy on a review run is cleared after 30 days (12).
- **FR-008** The sign-in start rebuilds after the checkout moved, and backs up the database before it
  migrates (6, 7).
- **FR-009** The app cannot be framed (8).

## Not user visible

The CI gate waits for every job (3), the server folders have no import cycle (14), shared run code (13),
line endings and docs (15).

## Accessibility

No new screen or control. The quick check button keeps its label while it runs and the result is
announced in the existing live region.
