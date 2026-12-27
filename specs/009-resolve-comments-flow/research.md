# Research: Resolve Comments Flow

Decisions taken by Claude on the user's instruction ("choose the best decisions yourself"). Facts about the
existing code come from a read of `src/server/ai`, `src/server/github`, `src/server/review`, the schema and the
UI at the start of planning (2026-12-17). Nothing here was proven against real Copilot or GitHub (Principle XV).

## R1. How a proposal is produced: a read-only run that returns structured edits

- **Decision**: The Resolve run uses the same Copilot profile as a review run: tools `view,grep,glob` only,
  `shell`, `url` and `write` denied, worktree must be clean, any change is reverted and reported. The model does
  not write files and does not write a unified diff. For each target it returns **edits**:
  `{ path, find, replace }` (the `find` text must occur exactly once in the file at the PR head) or
  `{ path, create }` (a new file with its full text), plus an explanation and a drafted reply. A target that
  needs no code change returns `noChangeNeeded: true` and a reply.
- **Rationale**: (a) The feature 005 record says the editing tool names (`edit`, `create`) were never confirmed
  live (`TODO(L2-fix)`), and constitution XV forbids confirming them before the user's explicit action; a
  read-only run needs no unproven name. (b) Model-written unified diffs fail often on line counts and context;
  exact-text edits are checked mechanically. (c) A read-only run cannot damage the worktree, so FR-008 holds by
  construction and the existing `review_modified_files` guard stays as the safety net. (d) The app, not the
  model, produces the diff text the user sees, with `git`.
- **Alternatives**: Edit-tool run with captured `git diff` (unproven tool names, one combined change set that
  cannot be split per proposal). Model-written unified diffs (fragile). One Copilot run per comment (correct
  isolation but N premium requests and N worktree preparations).
- **Consequence for feature 005**: the `fix` run kind changes: tool list becomes the review list; its output
  schema and validation are replaced. Recorded as an amendment in `contracts/fix-answer.md`; tests in
  `tests/ai/run-args.test.ts`, `output-schema.test.ts` and `answer*.test.ts` are updated.

## R2. Per-proposal diff and isolation

- **Decision**: After the answer is validated, the app turns each proposal's edits into a diff **one at a time
  against the clean head**: write the edited file contents inside the worktree (path checked with
  `resolveInsideWorktree`, no symlink out), run `git diff --no-color --no-ext-diff --binary=false HEAD -- <paths>`
  (with `git add -N` for created files), then restore the files (`git checkout -- <paths>`, remove created
  files). The stored diff is the proposal's text; the worktree is clean again after each proposal. A proposal
  whose `find` text is missing or ambiguous fails on its own (FR-005).
- **Rationale**: Gives an exact, git-made diff per proposal, independent of the others, so approve and reject
  work per proposal and conflicts appear only when applying (R3).
- **Alternatives**: In-memory diff library (new dependency, no gain). Temporary second worktree (a second
  worktree per PR bends constitution XII).

## R3. Apply, un-apply and the combined diff

- **Decision**: The apply step takes the approved proposals in the order I approved them and, for each, runs
  `git apply --check` then `git apply` (stdin from the stored diff, which may be my edited diff) in the PR's
  worktree. A proposal that does not apply is marked `apply_failed` with git's reason and skipped; others
  continue. **Back to proposals** reverses the applied proposals with `git apply -R` in reverse order, leaving
  my own manual changes (anything not in an applied diff) untouched. The combined diff is `git diff HEAD`
  (tracked and added-intent files) split by file; a file counts as **by hand** when its content differs from
  what the applied proposals alone would produce (computed by comparing with the sum of stored diffs).
- **Rationale**: Reuses git for correctness; no custom merge. Applied-state is stored per proposal so a restart
  can show it.
- **Edit diff**: the user edits the unified diff text; `git apply --check` against the clean head (applied
  proposals reversed first) validates it before it replaces the stored diff.
- **Alternatives**: 3-way apply (`--3way`) hides conflicts; rejected by FR-009 ("never silently").

## R4. Worktree must be clean to start a run

- **Decision** (spec clarification 1): `startResolveJob` refuses when the worktree has any change
  (`isWorktreeDirty`), with "Push or discard your own changes in the worktree first". Manual edits made in VS
  Code therefore go through the apply step (they show in the combined diff) or are discarded. Regenerate while
  applied proposals exist is refused the same way and asks for **Back to proposals**.
- **Rationale**: Keeps the review-profile safety check unchanged and makes "clean after a run" testable.

## R5. Commit

- **Decision**: New server module `src/server/resolve/commit.ts`: `git add -A`, then
  `git commit --no-verify -m <subject> -m <body>` in the worktree, using the identity of the clone's git
  config (read first with `git config user.name/user.email` so a missing identity fails with a clear message
  before anything is staged). `--no-verify` because repository hooks are project commands that must run only on
  an explicit user action (XII); the quick check is the visible substitute. Commit message is drafted
  deterministically (no AI call): subject `Address review comments`, body one bullet per handled target
  (`path:line` or `general comment by @author`, first sentence of the explanation). It never contains a
  trailer, signature or tool mention (clarification 2).
- **Run lock**: `acquireRunLock(worktreePath, "fix")` is held across commit and push, so a Copilot run cannot
  start in the middle.
- **Alternatives**: `git commit -F -` (the `git()` helper has no stdin support). Letting hooks run (can hang or
  start arbitrary tools without the user pressing anything).

## R6. Push and staleness

- **Decision**: Before commit and again before push, `readLive` re-reads the PR; if `headOid` differs from the
  head the worktree was prepared on, the flow stops with `stale_head` and offers to refresh. The push itself is
  the existing `pushHead({worktree, target})` (normal push of `HEAD:<branch>`; never force; its own guards for
  fork, branch name, origin match). `fork` PRs are refused before any run starts (FR-028) using
  `checkPushTarget` on the live target.
- **After push**: the worktree HEAD is the new commit; the stored `pushed_oid` is the base of the reply links;
  the worktree is reused for later runs because `ensureWorktree` already handles `moved` when the PR head
  changes to our commit and the tree is clean.

## R7. Replies and resolves (GitHub writes)

- **Decision**: New write module `src/server/github/operations/thread-writes.ts` (not in `pr-detail.ts`, whose
  read-only contract test would fail), exported from `index.ts`, with three operations over GraphQL:
  `addPullRequestReviewThreadReply` (thread reply), `resolveReviewThread`, and `addComment` (PR conversation
  comment, subject = the PR node id). Each is Zod-validated on input and response; errors go through
  `toWriteError`; a missing or unreadable response after sending is `outcome_unknown`.
- **No double send**: every reply and resolve has a row in `resolve_replies` with a state
  (`draft`, `sending`, `sent`, `failed`, `skipped`). The row is set to `sending` before the call. For a row
  found in `sending` (after a crash) or after `outcome_unknown`, the app first reads the thread (or the PR
  conversation) and checks whether a comment of mine with exactly that body already exists after the send
  started; if so the row becomes `sent` without a second post. A resolve is idempotent on GitHub, and is only
  sent when the thread is still unresolved.
- **General comment quote**: body is `> <first 300 characters of the original, one blockquote per line>\n\n@<author> <reply>`.
- **Alternatives**: REST for thread replies (needs a database id the app does not store). One batched mutation
  (a failure would hide which part failed; FR-021 wants per-item results).

## R8. Quick check

- **Decision**: A per-repository text value in a new table `quick_check_commands` (pattern of
  `linked_issue_repos`; `known_repositories` is rebuilt on each fetch). Saved text is split into an argument
  list by a small pure parser (`src/lib/resolve/command.ts`) that accepts quotes and refuses unquoted shell
  syntax (`& | ; < > ^ % $ \``, `&&`, `||`, a leading environment assignment). The first item is resolved with
  `resolveExecutable`; on Windows only `.exe` and `.com` can be started (as for Copilot), so a script wrapper
  such as `npm.cmd` is refused when saved, with the hint to use `node`, `powershell -NoProfile -Command "..."`
  or the program's own `.exe`. The runner (`src/server/resolve/quick-check.ts`) uses `spawnSafe` with the
  scrubbed environment plus removal of `DATABASE_URL`, cwd = worktree, 5 minute limit, 2 MiB output cap, tree
  kill on limit, output redacted and trimmed to the last 64 KiB for display.
- **Result record**: one row per PR (`resolve_quick_checks`) with status, tail of output, duration and a
  **fingerprint** of the worktree (hash of `git diff HEAD` plus untracked file list). The panel compares the
  stored fingerprint to the current one and shows "out of date" on a difference.
- **Alternatives**: shell execution (refused by XII). A separate settings page (one field in Repositories is
  enough).

## R9. Open in VS Code

- **Decision**: `src/server/resolve/vscode.ts` looks for `Code.exe` in the three standard places
  (`%LOCALAPPDATA%\Programs\Microsoft VS Code`, `%ProgramFiles%\Microsoft VS Code`,
  `%ProgramFiles(x86)%\Microsoft VS Code`) and starts it detached with the argument list `[worktreePath]`, scrubbed
  environment, no shell. The path and the folder come from the managed worktree check (`isManagedPath`). When
  not found or the start fails, the action returns the worktree path and a message.
- **Rationale**: `code` on Windows is a `.cmd` wrapper which the app must not start through a shell (XII). A
  `vscode://file/...` link would need no executable but opens a folder only if the protocol handler is set
  and cannot be confirmed from the server; kept out.
- **Prepares worktree first** through `ensureWorktree` when none exists (same progress as a run, read-only
  actions).

## R10. Where state lives

- **Decision**: One migration `0006_resolve_flow.sql` adds tables `resolve_runs`, `resolve_proposals`,
  `resolve_pushes`, `resolve_replies`, `resolve_quick_checks`, `quick_check_commands`, a boolean column
  `settings.also_resolve_default` (default false), and replaces the CHECK constraint on
  `activity_entries.kind` with the added kinds `commit_pushed`, `thread_reply`, `thread_resolved`,
  `pr_comment`, `quick_check`. Details in [data-model.md](data-model.md). Own tables rather than a new
  `review_runs.mode` because the review status reader and run panel key on `review_runs`, and resolve runs have
  different columns.
- **Cleanup**: when a PR ends, the lifecycle sweep (feature 007/004: `src/server/review/lifecycle.ts`) also
  deletes its resolve rows (FR-031, D18). Foreign keys cascade from `resolve_runs`.

## R11. Run orchestration and status

- **Decision**: `src/server/resolve/run.ts` mirrors `startReviewJob`: DB-level lock (a `running` row for the PR
  node), `registerRun`/`cancelActiveRun` from `active-runs.ts` (ids are shared in one map, so resolve runs use
  ids offset by a prefix: the key is `"resolve:<id>"`; `active-runs.ts` is generalised from `number` to
  `string | number` keys), stages `worktree`, `clone`, `asking`, `preparing` (diffs), `finishing`, injectable
  `ResolveDeps` for tests and the fixture stack, status reader `readResolveStatus` and route
  `GET /api/resolve/runs/[id]`. The panel polls like `AiRunPanel`.
- **Max targets**: 20 (clarification 3), enforced in the Zod input and again in the action.
- **Target data**: threads and general comments come from a live `fetchPrDetail` read at press time (not the
  stored copy); the prompt carries each target's id, path, line, outdated flag and the conversation (capped,
  untrusted block). Findings come from `draft_comments` rows of my self-review draft.

## R12. Prompt

- **Decision**: `src/lib/resolve/prompt.ts` builds the prompt on the shape of `review-prompt.ts`: a Task section
  (fixed text), the Rules block (same rule renderer as review), the optional instruction, then one
  **untrusted-data** block per target with its ref (`thread:<id>`, `comment:<id>`, `finding:<id>`), file, line,
  and text. The answer format section describes `fix-answer`. The language line follows the review prompt
  (English unless the instruction says otherwise: there is no language setting in the app, confirmed in the
  code, so spec Assumption on language reduces to that).

## R13. UI placement

- **Decision**: A client `ResolveProvider` (selection set, proposals by ref, apply state) wraps the PR page
  next to `DraftProvider`. Pieces: a checkbox per target in `ThreadPanel` entries (and on thread and general
  comment boxes); **Resolve with AI** next to the existing button in `AiRunPanel` when the PR is mine and not a
  fork; `ProposalBox` rendered inside `ThreadBox` (and in the General timeline items and under a self-review
  `DraftBox`); `ResolveDock` (new, below the run panel) for the apply step with combined diff, Run quick check,
  Commit and push dialog and the reply dialog; **Open in VS Code** and **Discard worktree** buttons in the dock
  header. Keyboard: new action `approve` (key `a`) in `src/lib/review/keymap.ts`; proposal buttons use the
  `data-action` names edit, delete (= Reject), restore (= undo approve or reject), approve, and the box is an
  `article[data-comment-id]` so navigation keys work.
- **Setup**: a "Quick check" text field per repository inside `RepoPicker` (next to the Jira checkbox) with a
  `setQuickCheck` action; a switch **Pre-tick "also resolve thread"** in `ScopeControls`.
- **Component sourcing**: existing project components first; 21st search task T-UI as in features 006/007; the
  OAuth sign-in cannot complete in a non-interactive session, so the fallback to custom with project tokens is
  recorded in the task.

## R14. Test strategy (Principle XV)

- **Unit** (`tests/unit/resolve`): edits-to-diff pure checks, command parser, commit message and reply drafting,
  state machine, prompt text (hostile text stays inside the data block).
- **ai project** (`tests/ai/resolve-*.test.ts`): real git with `makeWorld` (bare origin): run through a fake
  Copilot answer file → proposals; apply and back; commit and push to the bare origin; moved-branch rejection;
  quick check against `process.execPath` scripts; hooks not run (`--no-verify` proven with a failing
  pre-commit hook).
- **Contract** (`tests/contract/github/thread-writes.test.ts`): recorded-request spy as in `review-writes.test.ts`,
  hand-written response fixtures including `outcome_unknown`.
- **Integration** (Postgres): run lock, proposals store, replies ledger, lifecycle cleanup, migration.
- **E2E** (fixture stack): canned `ResolveDeps` plus fixture-server cases for the three mutations with a
  request log: story 1 to 3 on the PR page, fork disabled, keyboard, axe. Visual baselines only for the
  new dock and proposal box.
- **Never**: real GitHub, real Copilot, or any live push; the proof on the draft test repository (confirming a
  read-only fix answer and the mutations) is a documented manual step in quickstart section 7, done only on
  the user's explicit action.

## R15. Failure taxonomy additions

- **Decision**: add `commit_failed` (nothing committed; message names missing identity or git's refusal),
  `patch_failed` (a proposal's diff does not apply) and `stale_head` (PR moved) to
  `src/lib/ai/failures.ts` with messages and `changed` values, amending
  `specs/005-copilot-cli-spike/contracts/failure-taxonomy.md`. Quick check and Open in VS Code outcomes are
  not AI failures and use their own result types.
