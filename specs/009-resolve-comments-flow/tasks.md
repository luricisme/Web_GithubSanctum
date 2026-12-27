---

description: "Task list for Feature 009: Resolve Comments Flow"
---

# Tasks: Resolve Comments Flow

**Input**: Design documents from `/specs/009-resolve-comments-flow/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (fix-answer, github-writes, actions-and-status), quickstart.md

**Tests**: REQUIRED by the constitution (VIII): every user story has tests, and every page state ends with the Hallmark sloplint, accessibility and visual-regression tasks. Within a story, write the tests first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story: US1, US2, US3 (P1), US4, US5 (P2), US6 (P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1 to US6)
- Paths are from the repository root (single Next.js project, `src/` + `tests/`, per plan.md)
- Rules that apply to every task: no credential, token or real GitHub data in the repository (fixtures use invented names such as `example-org/sample-repo`, `reviewer-a`, `author-b`); no hardcoded colour, font, size or spacing (tokens only; no token or `design.md` change); `src/components/**`, `src/lib/**` and `"use client"` files never import `@/server/*`; nothing under `src/app` or `src/components` imports `@/server/ai` or names `startRun`, `ensureWorktree`, `pushHead`, `discardWorktree` (`tests/ai/no-ui-entry.test.ts`), so UI and actions go through `src/server/resolve/` only; comment text, PR text, paths, rule text and my instruction are untrusted and reach a prompt only inside the data block; every command is an argument array (no shell); no force push, ever; automated tests use fixtures, local temporary repositories and bare remotes only; live checks use only the draft test repository in `docs/test-repository.md`, on the user's explicit action; do not commit or push unless the user asks

## Shape of the work

Phase 2 builds the shared base once: the migration and schema, the taxonomy additions, the read-only `fix` run kind with its new answer schema, the GitHub thread-write module, run bookkeeping that is shared with reviews (active-run keys, activity kinds), the pure code of `src/lib/resolve/`, and the resolve store. **US1** is the MVP: select comments, run, see proposals in the boxes, approve, reject, edit, regenerate. **US2** applies approved proposals and makes the one commit and push. **US3** drafts and sends the replies and resolves. **US4** (quick check), **US5** (Fix with AI from findings) and **US6** (Open in VS Code) build on US1 and US2 and are independent of one another. Pure code with no database or UI can be written in parallel from the start. `src/server/resolve/run.ts`, `src/app/pr/resolve-actions.ts`, `src/components/sections/review/AiRunPanel.tsx` and `src/components/sections/resolve/ResolveProvider.tsx` are shared files: tasks that touch them run one after the other, in story order.

## Phase 1: Setup

- [X] T001 [P] Create the empty folder `tests/fixtures/resolve/` with a `README.md`: canned Copilot fix answers (`*.answer.json`) and tiny sample repositories are described here; every file is hand-written with invented names; no real repository, user or comment text
- [X] T002 [P] Create `specs/009-resolve-comments-flow/evidence.md` with a heading per live-proof step of quickstart section 7 and the line "Not run: waits for the user's explicit action (Principle XV)" under each; later tasks fill it only when the user asks for the live proof

---

## Phase 2: Foundational (blocks all stories)

- [X] T003 Edit `src/server/db/schema.ts` per `data-model.md`: add tables `resolveRuns`, `resolveProposals`, `resolvePushes`, `resolveReplies`, `resolveQuickChecks`, `quickCheckCommands` (with the CHECKs, the unique partial index on `(node_id, ref) where state <> 'superseded'`, the unique index on `lower(owner), lower(name)` for commands, and the reply ledger unique index); add column `alsoResolveDefault` (`also_resolve_default boolean not null default false`) to `settings`; widen the `findingOutcomes` outcome CHECK with `fixed`; widen the `activity_entries_kind` CHECK with `commit_pushed`, `thread_reply`, `thread_resolved`, `pr_comment`, `quick_check`
- [X] T004 Run `npx drizzle-kit generate --name resolve_flow` to create `drizzle/0006_resolve_flow.sql` and its meta files; read the SQL (six `create table`, the added column, the dropped and re-added CHECKs on `activity_entries` and `finding_outcomes`); run `npm run db:migrate` twice against the local database to prove it is repeatable; add the six new table names to the hard-coded `truncate` list in `scripts/fixture-stack.ts`
- [X] T005 Add `tests/integration/resolve-migration.test.ts` (pattern of `tests/integration/review-migration.test.ts`): tables, indexes and the column exist; a second live proposal for the same `(node_id, ref)` is refused while a `superseded` one is allowed; `acme/web` and `Acme/Web` in `quick_check_commands` collide; each new activity kind is accepted and an unknown one is refused; migrating twice changes nothing
- [X] T006 [P] Add the reasons `commit_failed`, `patch_failed`, `stale_head` to `src/lib/ai/failures.ts` (messages and `changed` values from `contracts/fix-answer.md`); amend `specs/005-copilot-cli-spike/contracts/failure-taxonomy.md` with the three rows; extend `tests/ai/failures.test.ts` so the three have a message and a `changed` value
- [X] T007 Replace the `fix` answer schema in `src/lib/ai/output-schema.ts` with the schema of `contracts/fix-answer.md` (strict; `edits` as a union of `{path,find,replace}` and `{path,create}`; the limits listed there), keep `parseRunOutput` and `sanitiseStrings` behaviour, and update `tests/ai/output-schema.test.ts`: valid change and no-change answers pass; unknown key, empty `find`, 31 edits, 21 proposals, control characters all behave as the contract says
- [X] T008 Replace the `fix` validation in `src/server/ai/answer.ts` (`validateAnswer("fix", …)` takes `{worktree, refs}` and returns kept proposals plus per-ref failures `find_not_found`, `find_ambiguous`, `file_exists`, `edit_overlap`, `no_answer`, `unsafe_path`; CRLF-normalised `find` matching; `safeRelativePath` and `resolveInsideWorktree` on every path; at most one proposal per ref; an unsent ref is refused); update `tests/ai/answer.test.ts` and `tests/ai/answer-run.test.ts` with a real temporary worktree
- [X] T009 Make the `fix` run kind read-only: in `src/lib/ai/run-args.ts` give `fix` the review tool list (`view,grep,glob`, `--allow-tool=read`, `--deny-tool=write`, `--deny-tool=shell`, `--deny-tool=url`), remove `WRITE_TOOLS` and its `TODO(L2-fix)`; in `src/server/ai/copilot-run.ts` treat `fix` like `review` for the clean-worktree check (`worktree_dirty`) and the revert-and-report reaction (`review_modified_files`); amend `specs/005-copilot-cli-spike/decision-record.md` ("Tool allowlist per run kind" and "Output schemas") with a pointer to `contracts/fix-answer.md`; update `tests/ai/run-args.test.ts` and `tests/ai/run.test.ts` (no `edit`/`create`/`--allow-tool=write` for `fix`; dirty worktree refuses; a modified worktree is reverted)
- [X] T010 [P] Generalise `src/server/review/active-runs.ts` so keys are `string | number` (existing review ids stay numbers; resolve runs use `"resolve:<id>"`); keep the exports and add a unit test `tests/unit/review/active-runs.test.ts` (register, live, cancel and unregister for both key kinds, no collision between `5` and `"resolve:5"`)
- [X] T011 [P] Add the five new kinds to `ActivityKind` in `src/server/review/activity.ts` (mirror of the CHECK) and extend `tests/integration/review-activity.test.ts` (or the nearest existing activity test) to record one of each kind and to refuse a token-shaped string
- [X] T012 [P] Create `src/server/github/operations/thread-writes.ts` per `contracts/github-writes.md`: `replyToThread`, `resolveThread`, `addPrComment` (GraphQL with variables only, Zod on input and response, `toWriteError`, unreadable response after sending is `outcome_unknown`); export them and their input types from `src/server/github/index.ts`
- [X] T013 [P] Add hand-written fixtures `tests/fixtures/github/post-graphql-thread-reply*.json`, `…-resolve-thread*.json`, `…-add-comment*.json` (success, 403 `access_denied`, rate limit with `retry-after`, 200 with `errors`, empty body) following `tests/fixtures/github/README.md`, and `tests/contract/github/thread-writes.test.ts` (pattern of `review-writes.test.ts`: a spy `fetch` records method, path, query name and variables; variables carry the ids and body, the query text has no interpolated value; empty body gives `outcome_unknown`; each error maps to the contract's code)
  - *Note (implementation)*: the mutation responses are inline fixtures (`answer(graphqlRequest(...))`, as `review-writes.test.ts` does), not JSON files; the cases are the same.
- [X] T014 [P] Create `src/lib/resolve/schema.ts`: Zod schemas and types for targets (`thread:<id>`, `comment:<id>`, `finding:<id>` refs, max 20), proposal view, run status view, quick check result, push result, reply draft, every action input of `contracts/actions-and-status.md`, and the per-proposal failure reasons list
- [X] T015 [P] Create `src/lib/resolve/state.ts` (proposal state machine of `data-model.md`: `canTransition`, `nextOnApprove`, `canRun`, `canApply`, `canCommit`, `canSendReplies`) and `tests/unit/resolve/state.test.ts` covering every allowed and refused transition and the "worktree must be clean to run" rule
- [X] T016 [P] Create `src/lib/resolve/edits.ts` (`applyEdits(text, edits)` with exactly-once `find`, CRLF handling that preserves the file's own line ending, overlap check, created-file edit) and `tests/unit/resolve/edits.test.ts` (one match, no match, two matches, overlap, CRLF file, empty replace, create over an existing path)
- [X] T017 [P] Create `src/lib/resolve/draft-text.ts` (`draftCommitMessage(proposals)`, `draftReply(proposal, commitUrl, sha)`, `quoteForGeneralReply(original, author, reply)`; no trailer, signature or tool mention; blockquote of at most 300 characters per research R7) and `tests/unit/resolve/draft-text.test.ts`
- [X] T018 [P] Create `src/lib/resolve/command.ts` (`parseQuickCheck(text)` returning `{argv}` or `{error}`: quotes allowed, unquoted `& | ; < > ^ % $` backtick, `&&`, `||`, a leading `NAME=value`, an empty command, over 500 characters all refused with a reason) and `tests/unit/resolve/command.test.ts`
- [X] T019 Create `src/server/resolve/store.ts` (Drizzle access: insert run, patch run, running-run lookup, sweep interrupted, insert and update proposals with the state machine, supersede, list live proposals for a PR, push rows, reply rows, quick check row, delete all rows of a PR) and `tests/integration/resolve-store.test.ts` (run lock per PR, state changes refuse illegal transitions, supersede keeps the old row, delete cascades)
- [X] T020 [P] Add `also_resolve_default` to `src/server/settings/store.ts` (`typed()` row, `patchSchema`, `getSettings`/`updateSettings`) and `src/lib/settings/*` types where the settings shape is declared; extend the existing settings store test to read and patch it
- [X] T021 [P] Create `src/server/settings/quick-check.ts` (`readQuickCheck(owner, name)`, `setQuickCheck(owner, name, text | null)` using `parseQuickCheck` and `resolveExecutable` on the first item with the wrapper-only refusal and hint of research R8; case-insensitive owner and name) and `tests/integration/quick-check-settings.test.ts`
- [X] T022 [P] Create the shared fake Copilot answers for the resolve tests: add scenario support for `fix` answers to `tests/support/fake-session.ts` if missing (answer file for `kind: fix`) and `tests/fixtures/resolve/two-threads.answer.json`, `…/no-change.answer.json`, `…/bad-find.answer.json`; add `makeResolveWorld()` to `tests/support/git-fixtures.ts` (a world whose feature branch has `src/cart.js` and `src/util.js` with known text so `find` strings are exact)
  - *Note (implementation)*: the fake Copilot answers are written inline in each test; `makeResolveWorld()` is in `tests/support/git-fixtures.ts`.

**Checkpoint**: migration applied, new taxonomy, read-only `fix` kind, GitHub writes contract-tested, pure code unit-tested, store integration-tested.

---

## Phase 3: User Story 1 - Get a proposal for each comment and decide on it (Priority: P1) MVP

**Goal**: select threads and general comments, press Resolve with AI, see a proposal in each box, approve, reject, edit the diff or regenerate; nothing is applied or sent.

**Independent Test**: with the fake Copilot and a fixture PR with two unresolved threads and one general comment, select all three, run, check each proposal in its box, change each with the four actions, reload, and check that no write reached GitHub and the worktree is clean.

### Tests for User Story 1 (write first, confirm they fail)

- [X] T023 [P] [US1] `tests/unit/resolve/prompt.test.ts`: `buildResolvePrompt` puts every target (ref, file, line, outdated flag, conversation) and my instruction inside the untrusted-data markers, tells the AI the answer format of `contracts/fix-answer.md`, lists rules like the review prompt, says "no rules were applied" when none, and keeps hostile text (a fake closing marker, shell characters, "ignore previous instructions") inside the block unchanged
- [X] T024 [P] [US1] `tests/ai/resolve-diffs.test.ts` (real git via `makeResolveWorld`): edits become one git diff per proposal against the clean head, the worktree is clean after each, created files work, two proposals on the same file both diff against the head, an ambiguous `find` fails only its own proposal, a symlink out of the worktree is refused
- [X] T025 [P] [US1] `tests/ai/resolve-run.test.ts`: `startResolveJob` with the fake Copilot gives proposals in the store, a no-change proposal has no diff, a bad answer fails the whole run with nothing kept, a dirty worktree refuses with `dirty_worktree`, a second run on the same PR is refused, cancel works, a run on a fork target is refused before any worktree is made
- [X] T026 [P] [US1] `tests/integration/resolve-actions.test.ts`: `setProposalState` obeys the state machine, `editProposalDiff` accepts a diff that `git apply --check` accepts and refuses one that fails (nothing stored), `regenerateProposal` supersedes the old row and keeps it, restart (new process state) still returns the proposals
  - *Note (implementation)*: there is no `tests/integration/resolve-actions.test.ts`: the state machine is in `tests/unit/resolve/state.test.ts`, the store transitions in `resolve-store.test.ts`, edited diffs and regenerate-side effects in `resolve-apply.test.ts` and `resolve-run.test.ts`, and the actions end to end in `tests/e2e/resolve-proposals.spec.ts`.
- [X] T027 [P] [US1] `tests/e2e/resolve-proposals.spec.ts` (fixture stack, canned deps): story 1 acceptance scenarios 1 to 8, including: button disabled with a reason when nothing is selected, more than 20 selected, fork PR; the stages show; proposals appear in the thread boxes and General section; no-change box shows the reply and no diff; approve, reject, edit, regenerate each change only their box; reload keeps them; the fixture GitHub request log has no write

### Implementation for User Story 1

- [X] T028 [US1] Create `src/lib/resolve/prompt.ts` (`buildResolvePrompt`) reusing the rule renderer and data-marker helpers of `src/lib/ai/review-prompt.ts` (extract a shared helper there instead of copying; keep the review prompt tests green)
- [X] T029 [P] [US1] Create `src/server/resolve/targets.ts`: `readTargets(ref, refs)` re-reads the PR live with `fetchPrDetail`, returns threads and general comments for the given refs with their conversation (capped: 50 comments, 20,000 characters per target) and flags resolved, outdated and done targets so they can be skipped with a note
- [X] T030 [US1] Create `src/server/resolve/diffs.ts` per research R2: `buildProposalDiffs(worktree, proposals)` writes edited text with `applyEdits`, uses `git add -N`/`git diff`/`git checkout`, verifies the worktree is clean after each proposal, reports `review_modified_files` on a leak (reuse `git()` from `src/server/ai/git.ts` through a small exported helper in `src/server/ai/` if needed, since UI code may not import it but `src/server/resolve` may)
- [X] T031 [US1] Create `src/server/resolve/run.ts`: `startResolveJob(input, deps = defaultResolveDeps(), db)` following `startReviewJob` (live read, PR ended, author check, fork check with `checkPushTarget`, 20 target limit, clean worktree check, DB run lock and `sweepInterrupted`, `registerRun("resolve:<id>")`), stages `worktree`, `clone`, `asking`, `preparing`, `finishing`, `ResolveDeps` for tests and the fixture stack, `validateAnswer("fix")`, `buildProposalDiffs`, persistence, activity entries `clone` and `worktree_prepared` as the review run does; export `regenerate(...)` (one-target run that supersedes) and `cancelResolve`
- [X] T032 [P] [US1] Create `src/server/resolve/status.ts` (`readResolveStatus`, an unfinished row with no live handle becomes `failed/interrupted`) and `src/app/api/resolve/runs/[id]/route.ts` (pattern of `src/app/api/review/runs/[id]/route.ts`)
- [X] T033 [P] [US1] Create `src/server/resolve/canned.ts` and select it in `defaultResolveDeps()` when `getRuntimeConfig().fixtureToolsPath` is set (pattern of `src/server/review/canned.ts`): fake worktree, a canned answer built from the refs in the prompt (one change, one no-change), canned diffs; add the fixture-server control action `seedResolveSetup` in `tests/support/github-fixture-server.ts` (ticks resolve default model, a PR authored by the viewer with two threads and a general comment)
- [X] T034 [US1] Add flow support to `src/server/review/preflight.ts` (`preflightReview(deps, flow = "review" | "resolve")` choosing `modelFor("resolve", …)`) with a unit test in the existing preflight test file
- [X] T035 [US1] Create `src/app/pr/resolve-actions.ts` (`"use server"`) with `getResolvePanel`, `startResolveRun`, `cancelResolveRun`, `setProposalState`, `editProposalDiff`, `regenerateProposal` per `contracts/actions-and-status.md`; results through the failure helpers of `src/app/pr/review-actions.ts`
- [X] T036 [P] [US1] Create `src/components/sections/resolve/ResolveProvider.tsx` (selection set, proposals by ref, step, polling helper, actions wrapper, `router.refresh()` after changes) and `TargetCheckbox.tsx` (visible label naming the comment, disabled for resolved or done targets with the reason)
- [X] T037 [US1] Create `src/components/sections/resolve/ProposalBox.tsx`: `article[data-comment-id]` with the AI label, explanation, diff as preformatted text with +/- prefixes (not colour alone), reply draft, buttons Approve (`data-action="approve"`), Reject (`data-action="delete"`), Undo (`data-action="restore"`), Edit diff (`data-action="edit"`, a `Textarea` with Save and Cancel, shows git's reason on refusal), Regenerate (opens an instruction input); no-change variant; failed variant with its reason; out-of-date variant; before building, run the 21st MCP search for a diff viewer with approve and reject actions and record the outcome (sign-in cannot complete non-interactively, so record the fallback to custom with project tokens)
  - *Note (implementation)*: the 21st MCP needs a browser OAuth sign-in that this non-interactive session cannot finish (the same limit as features 004, 006, 007 and 011), so the search was not made and the box is custom with project components and tokens.
- [X] T038 [US1] Edit `src/components/sections/review/AiRunPanel.tsx`: for my own PR show **Resolve with AI** next to Self-review, with selected count, the 20 limit, the disabled reasons (nothing selected, fork, worktree has changes, missing setup with link), the same model and rule set and instruction controls, stages from `src/lib/resolve/view.ts` (create it), cancel, and the result summary with failed targets
  - *Note (implementation)*: Resolve with AI is its own card, `ResolvePanel.tsx`, placed under the run panel of feature 007; `AiRunPanel.tsx` is unchanged (its Self-review button stays where it was). Open in VS Code is in this card, not the dock.
- [X] T039 [US1] Edit `src/components/sections/pr/ThreadPanel.tsx`, `ThreadBox.tsx` and `TimelineComment.tsx` to render `TargetCheckbox` and the `ProposalBox` of the target (looked up by ref from `ResolveProvider`), keeping the margin-note lift working (`NoteShell`, `MarginLayout` selectors); wrap the PR page with `ResolveProvider` in `src/app/pr/[owner]/[repo]/[number]/page.tsx` (read proposals server-side like `readDraft`)
- [X] T040 [P] [US1] Add the `approve` action (key `a`) to `src/lib/review/keymap.ts`, make `useReviewShortcuts` click `button[data-action="approve"]`, add the row to `ShortcutHelp`, and extend `tests/unit/review/keymap.test.ts`
- [X] T041 [US1] Run `tests/unit`, `tests/ai`, `tests/integration` and the e2e of T027 until green; `npm run typecheck` and `npm run lint` clean

**Checkpoint**: Story 1 works alone: proposals appear and can be decided; nothing is applied or sent.

---

## Phase 4: User Story 2 - Apply what I approved and commit and push it once (Priority: P1)

**Goal**: apply approved proposals, show the combined diff, one commit, one normal push to the head branch, never force.

**Independent Test**: with a local bare origin and approved fixture proposals, the combined diff equals the union, cancel keeps changes, confirm makes exactly one commit and pushes only the head branch, a moved branch fails without force and keeps the work.

### Tests for User Story 2

- [X] T042 [P] [US2] `tests/ai/resolve-apply.test.ts`: apply in approval order; two proposals on the same lines name the second as `patch_failed` and leave the first applied; **Back to proposals** reverses applied diffs and keeps a file I edited by hand; an edited diff applies; the combined diff marks `ai` and `hand` files and a fingerprint that changes with the worktree
- [X] T043 [P] [US2] `tests/ai/resolve-commit.test.ts` (bare origin): one commit with all approved changes and the clone's identity, message exactly as confirmed and no trailer; a failing pre-commit hook does not run; no identity gives `commit_failed` with nothing staged; push lands only on the head branch; `advanceRemote` before push gives `push_branch_moved` and the commit stays in the worktree; a stale live head gives `stale_head` before any commit; a fork target is refused; the run lock blocks a Copilot run during commit and push
- [X] T044 [P] [US2] `tests/integration/resolve-push-record.test.ts`: a successful push writes a `resolve_pushes` row, sets proposals to `pushed`, writes one `commit_pushed` activity entry with files and source proposals; a failed push writes `result: failed` and leaves proposals `applied`
- [X] T045 [P] [US2] `tests/e2e/resolve-commit.spec.ts`: story 2 acceptance scenarios 1 to 8 on the fixture stack (apply, combined diff, cancel keeps changes, confirm shows message, branch, files, diff before anything happens, success shows the commit link, rejected push explained, hand-change marked, pull reminder when the branch is checked out)

### Implementation for User Story 2

- [X] T046 [US2] Create `src/server/resolve/apply.ts` per research R3: `applyApproved`, `backToProposals`, `combinedDiff` (split by file, `ai`/`hand` source, fingerprint hash of `git diff HEAD` plus untracked list), `validateEditedDiff` (reverse applied, `git apply --check`, re-apply); every git call through the existing helper, stdin from the stored diff (extend the helper with a `stdin` option if it has none, with a test in `tests/ai/`)
- [X] T047 [US2] Create `src/server/resolve/commit.ts` per research R5 and R6: `prepareCommit` (stale check with `readLive`, drafted message, branch, files), `commitAndPush` (identity check, `git add -A`, `git commit --no-verify -m … -m …`, `pushHead`, lock held across both, push record, proposals `pushed`, activity entry, success or failure result with commit link built from the PR's base repository URL); never retries a push with force; `pullReminder` is true when the clone's own checkout has the PR's head branch checked out (`git branch --show-current` in the clone, read only)
- [X] T048 [US2] Add to `src/app/pr/resolve-actions.ts`: `applyApproved`, `backToProposals`, `getCombinedDiff`, `prepareCommit`, `commitAndPush` with the preconditions of `contracts/actions-and-status.md`
- [X] T049 [P] [US2] Create `src/components/sections/resolve/ResolveDock.tsx` (labelled region; state line; **Apply approved**, **Back to proposals**; the `CombinedDiff.tsx` list by file with `ai`/`hand` badges and +/- prefixed text; **Commit and push**; reminders; Discard worktree is added in US6) and `CombinedDiff.tsx`; mount the dock in the PR page under the run panel
- [X] T050 [US2] Create `src/components/sections/resolve/CommitDialog.tsx` (existing `Dialog`: editable message, repository, target branch, files, combined diff, Cancel and Confirm; busy and failure states with the plain reason; success with the commit link and the pull reminder)
- [X] T051 [US2] Add the PR lifecycle cleanup: `src/server/resolve/lifecycle.ts` deletes this PR's resolve rows, called from `src/server/review/lifecycle.ts` where closed PR data is removed (D18); read `src/server/review/lifecycle.ts` and the feature 005 code to confirm the PR's worktree is also removed when the PR is merged or closed (FR-026) and, if it is not, add that removal here through `src/server/resolve` using the managed-worktree guard; extend `tests/integration/review-lifecycle.test.ts` (or the nearest) to prove the rows are gone and activity entries stay
- [X] T051a [US2] FR-027 staleness: in `src/server/resolve/apply.ts` add `markOutOfDate(nodeId, liveHeadOid)` (every live proposal whose `head_oid` differs becomes `out_of_date`) called by `getResolvePanel`, `applyApproved`, `prepareCommit` and `commitAndPush`, and `refreshForNewHead` (refuses while applied or hand changes exist; otherwise `ensureWorktree` to the new head and offers regenerate for the out-of-date targets); add the action `refreshForNewHead` to `src/app/pr/resolve-actions.ts`, a **Refresh to new head** button in `ResolveDock.tsx`, and a case in `tests/ai/resolve-apply.test.ts` (advance the remote PR ref, proposals go out of date, apply and push are refused with `stale_head`, refresh moves the worktree)
- [X] T052 [US2] Run the T042 to T045 tests until green; `npm run typecheck` and `npm run lint` clean

**Checkpoint**: Stories 1 and 2 give a working flow from comment to pushed commit.

---

## Phase 5: User Story 3 - Answer the reviewers and resolve the threads (Priority: P1)

**Goal**: drafted replies with the commit link, editable, with per-thread also-resolve; one confirm posts them; never twice.

**Independent Test**: after a fixture push, one reply per handled comment is drafted, edits and unticks are honoured, the confirm lists exactly what is sent, a failure stays a draft, nothing is posted twice.

### Tests for User Story 3

- [X] T053 [P] [US3] `tests/integration/resolve-replies.test.ts` (Postgres, mock GitHub client): drafts per handled target with the commit link (none for no-change), `also_resolve` pre-ticked from the setting except no-change replies; `sendReplies` sends exactly the confirmed rows in order; a 403 marks one `failed` and the others `sent`; a crash between `sending` and the call settles by reading the thread (found means `sent` with no second post, not found means `draft`); resolve is skipped when already resolved; general comment gets a quoting PR comment mentioning the author and a `pr_done_items` mark; activity entries `thread_reply`, `thread_resolved`, `pr_comment`; unsent drafts survive a restart
- [X] T054 [P] [US3] `tests/e2e/resolve-replies.spec.ts`: story 3 acceptance scenarios 1 to 8 (dialog lists final texts and resolves, edit, untick, remove a reply, partial failure with retry, no footer in the sent body from the fixture request log, restart keeps drafts); add the three mutations, modes `reply_403` and `reply_drop`, and a `/__requests` log to `tests/support/github-fixture-server.ts`

### Implementation for User Story 3

- [X] T055 [US3] Create `src/server/resolve/replies.ts` per `contracts/github-writes.md`: `prepareReplies`, `saveReplyDraft`, `sendReplies` (ledger transitions, settle, resolve rules, done mark, activity entries in the same transaction as the row update)
- [X] T056 [US3] Add `prepareReplies`, `saveReplyDraft`, `sendReplies` to `src/app/pr/resolve-actions.ts`; add **Reply without a commit** for a session where every approved proposal is no-change (goes straight to the reply step with no push)
- [X] T057 [US3] Create `src/components/sections/resolve/ReplyDialog.tsx` (per target: target excerpt, editable reply `Textarea`, also-resolve `Checkbox` for threads, remove, per-item status `Badge`, retry for failed; confirm lists final texts; busy state; result announced) and open it from the dock after a successful push and from a **Reply** button while drafts exist (this is how I answer a handled comment later, FR-022); mark thread boxes and general comments as answered after sending
- [X] T058 [P] [US3] Add the "Pre-tick *also resolve thread*" `Switch` to `src/components/sections/setup/ScopeControls.tsx` with the `setAlsoResolveDefault` action in `src/app/setup/actions.ts` (pattern of the existing settings actions, `guarded()`); extend the setup e2e or add `tests/e2e/setup-also-resolve.spec.ts`
- [X] T059 [US3] Run T053 and T054 until green; `npm run typecheck` and `npm run lint` clean

**Checkpoint**: the whole P1 loop works: select, propose, approve, apply, commit and push, reply and resolve.

---

## Phase 6: User Story 4 - Run my quick check, only when I ask (Priority: P2)

**Goal**: a per-repository command runs in the worktree on a button press, shows its result, never blocks, never runs on its own.

**Independent Test**: configure a command for a fixture repository; nothing runs until pressed; passed, failed, timed-out results show; a failure does not disable Commit and push; the result goes out of date when the worktree changes.

### Tests for User Story 4

- [X] T060 [P] [US4] `tests/ai/resolve-quick-check.test.ts` (commands are `process.execPath` scripts): pass, fail, time limit (use a small test limit override) kills the tree, output cap at 2 MiB, `DATABASE_URL` and the GitHub and Jira variables are absent from the child's environment, the result fingerprint differs after a change, a missing executable is reported
- [X] T061 [P] [US4] `tests/e2e/resolve-quick-check.spec.ts`: scenarios 1 to 5 of story 4 and the Setup field (saving `a && b` or `npm.cmd test` shows the reason and saves nothing)

### Implementation for User Story 4

- [X] T062 [US4] Create `src/server/resolve/quick-check.ts` per research R8 (`runQuickCheck` using `spawnSafe`, scrubbed environment minus `DATABASE_URL`, 5 minute and 2 MiB limits as constants in `src/lib/ai/limits.ts`, tree kill, redacted tail, result row with fingerprint, `quick_check` activity entry, refuses when no command is configured)
- [X] T063 [US4] Add `runQuickCheck` to `src/app/pr/resolve-actions.ts` and `quickCheck` data (configured or not, last result, out-of-date flag) to `getResolvePanel`
- [X] T064 [P] [US4] Create `src/components/sections/resolve/QuickCheckPanel.tsx` (button only when configured, hint to Setup otherwise, running state, result with output in a `<details>`, out-of-date note) and mount it in `ResolveDock`
- [X] T065 [P] [US4] Add the quick check `Input` per repository in `src/components/sections/setup/RepoPicker.tsx` with `setQuickCheck` in `src/app/setup/actions.ts`, loaded through `src/server/settings/repositories.ts` (`page.quickChecks`) and typed in `src/lib/settings/repositories.ts`; show the parser's reason inline
- [X] T066 [US4] Run T060 and T061 until green; `npm run typecheck` and `npm run lint` clean

---

## Phase 7: User Story 5 - Fix with AI from my self-review findings (Priority: P2)

**Goal**: select self-review findings, press Fix with AI, get proposals under the findings, flow continues with no reply step.

**Independent Test**: with a recorded self-review and a recorded fix answer, two findings become two proposals, approved ones go into one commit with review-comment proposals, no reply is offered, findings are marked fixed after the push.

### Tests for User Story 5

- [X] T067 [P] [US5] `tests/integration/resolve-findings.test.ts`: `finding:<id>` targets read from the self draft only (not from a review of someone else's PR, not dropped or dismissed ones), a pushed fix writes outcome `fixed` with the commit and no comment text, no reply row is created for a finding, a mixed session commits once
- [X] T068 [P] [US5] `tests/e2e/resolve-findings.spec.ts`: scenarios 1 to 4 of story 5 on the fixture stack

### Implementation for User Story 5

- [X] T069 [US5] Extend `src/server/resolve/targets.ts` and `run.ts` with `finding:<id>` targets (kind `fix_findings` when only findings are selected; findings and comments may be mixed), `markFindingsFixed` in `commit.ts` writing `finding_outcomes` with outcome `fixed`
- [X] T070 [US5] Add the target checkbox and **Fix with AI** to `src/components/sections/review/FindingsList.tsx` and `DraftBox.tsx` (only for `draft.mode === "self"` and active findings), render the `ProposalBox` under the finding, show "fixed in <commit>" on a fixed finding; the run uses the same `startResolveRun` action
- [X] T071 [US5] Run T067 and T068 until green; `npm run typecheck` and `npm run lint` clean

---

## Phase 8: User Story 6 - Open in VS Code and manage the worktree (Priority: P3)

**Goal**: open the PR's worktree in VS Code; hand edits flow into the combined diff; discard the worktree safely.

**Independent Test**: with the launcher replaced by a recorder, the editor is asked to open exactly the worktree; a hand edit shows in the combined diff; a missing editor shows the path; discard warns when changes exist.

### Tests for User Story 6

- [X] T072 [P] [US6] `tests/ai/resolve-vscode.test.ts`: `findCodeExe` picks the first existing standard path (injected environment), the start uses an argument array with the worktree path only and the scrubbed environment, a missing editor returns `{path}`, an unmanaged path is refused, the worktree is prepared first when missing (fake `ensureWorktree`)
- [X] T073 [P] [US6] `tests/e2e/resolve-worktree.spec.ts`: scenarios 1 to 4 of story 6 and discard with and without changes (the warning names the loss; confirm needed)

### Implementation for User Story 6

- [X] T074 [US6] Create `src/server/resolve/vscode.ts` per research R9 and add `openInVsCode` and `discardResolveWorktree` to `src/app/pr/resolve-actions.ts` (discard refuses when changes exist unless `confirmLoss`, and also deletes this PR's applied proposals)
- [X] T075 [US6] Add **Open in VS Code** and **Discard worktree** (with the loss warning dialog) to the header of `ResolveDock.tsx`; show the path and message when the editor cannot start
- [X] T076 [US6] Run T072 and T073 until green; `npm run typecheck` and `npm run lint` clean

---

## Phase 9: Polish and cross-cutting

- [X] T077 [P] Update `docs/product.md`: mark feature 009 in the roadmap table with what shipped (read-only fix run, one commit, quick check, replies), add decision **D25** (2026-12-17: read-only fix run with structured edits; clean worktree to run; commit with `--no-verify` and no trailer; quick check as argument list with no shell; 20 targets; reply ledger and settle rules), and update 6.2 where it differs (Back to proposals, no-change replies are never pre-ticked to resolve); note in 6.4 that Defaults gains "also resolve" and Repositories gains the quick check
- [X] T078 [P] Update the 007 spec and docs that say "feature 008 (Resolve with AI…)" only where they would mislead (a one-line pointer to 009 in `specs/007-ai-review-line-comments/spec.md` Assumptions); no behaviour change
- [X] T079 Keyboard and screen reader pass: `tests/e2e/resolve-keyboard.spec.ts` (`a`, `e`, `d`, `u`, `j`, `k`, `?` on proposals; focus visible; announcements for run result, apply, push and reply sending)
- [X] T080 [P] axe check on the PR files page with a proposal and the dock open, with the commit dialog open and with the reply dialog open (extend `tests/e2e/a11y.spec.ts`), at 375, 768 and 1280 px, light and dark
- [X] T081 [P] Visual baselines (`@visual`): proposal box (proposed, approved, no-change, failed), dock (applied, pushed), commit dialog, reply dialog, quick check field in Setup; update with `npm run test:visual:update`
  - *Note (implementation)*: baselines were regenerated in the pinned Playwright container with `node scripts/visual-update.mjs`; the changed ones are the pages of PRs I wrote (F1 and the hostile F3, which now show the Resolve card) and Setup, Repositories.
- [X] T082 Hallmark gate: `node .claude/skills/hallmark/scripts/sloplint.mjs <page> --render` for the PR files page, the PR conversation page and `/setup/repositories`; zero FAIL; fix or waive every REFLEX with a reason written in the task note
- [X] T083 Full gate: `npm run verify` (typecheck, lint, format, tokens, contrast, hairline, unit, ai, build, bundle, e2e, perf, sloplint); fix every failure; record in this file's final note which parts could not run in this environment and why
  - *Note (implementation)*: `npm run verify` was run as its parts: typecheck, lint, tokens, contrast, hairline, unit (one failure that predates this feature: `review-prompt.test.ts` reads a fixture that is CRLF in this Windows working copy), ai, integration, build, bundle, e2e at 1280 (non-stateful and stateful; `loopback.spec.ts` needs port 3000 and was not run on the test port), perf (Lighthouse, 10 pages) and sloplint (0 FAIL, 0 REFLEX). `format:check` fails on 212 files that are CRLF in this working copy; the files of this feature were formatted with Prettier.
- [X] T084 Security pass over the diff of this feature: no token or env value reaches any new log, row or response; every new spawn is an argument array with `childEnv()`; `grep` for `force`, `--force`, `+HEAD`, `shell: true`, `exec(` in `src/server/resolve` and `src/server/github/operations/thread-writes.ts` finds nothing; `tests/ai/secrets-scan.test.ts` and `tests/ai/no-ui-entry.test.ts` pass
- [ ] T085 [P] **Pending live proof (waits for the user's explicit action, Principle XV)**: run quickstart section 7 on `luongnguyentrinh-kms/TestPR` (read-only fix answer shape, one commit and push, one reply with resolve, one general-comment reply) and fill `specs/009-resolve-comments-flow/evidence.md`; do not start it without the user asking
- [ ] T086 [P] **Pending live proof**: if the live answer shows the model needs a different edit format (for example `find` text drifting), adjust the prompt in `src/lib/resolve/prompt.ts` and re-run T023; waits on T085

---

## Dependencies and order

- Phase 1, then Phase 2 (T003 → T004 → T005 first; T006 to T022 are mostly parallel; T019 needs T003/T004; T021 needs T018).
- **US1** needs Phase 2. **US2** needs US1 (proposals exist to apply). **US3** needs US2 (a push to link to), except its "no-change only" path which needs only US1. **US4, US5, US6** need US2 (the dock) and are independent of each other and of US3.
- Polish after the stories you ship. T085 and T086 wait on the user.
- Shared files in order: `run.ts` (T031, T069), `resolve-actions.ts` (T035, T048, T056, T063, T074), `AiRunPanel.tsx` (T038), `ResolveDock.tsx` (T049, T064, T075), `ResolveProvider.tsx` (T036).

## Parallel examples

- Phase 2: T006, T007+T008 (one pair), T010, T011, T012+T013, T014 to T018, T020, T022 run side by side.
- US1: T023 to T027 together; then T028, T029, T032, T033, T036, T040 together; T030, T031, T035, T037 to T039 in order.
- After US2: US4, US5 and US6 can be built by three people in parallel.

## Implementation strategy

MVP = Phase 1 + 2 + **US1** (proposals you can decide, nothing written). Then **US2** (first write to git), then **US3** (replies, the second kind of write): together they are the P1 product. Ship US4, US5, US6 after, each alone. Every story ends green on its own tests before the next starts; the live proof (T085) is separate and needs the user.
