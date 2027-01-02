---

description: "Task list for Feature 007: AI Review → Line Comments"
---

# Tasks: AI Review → Line Comments

**Input**: Design documents from `/specs/007-ai-review-line-comments/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (github-review-operations, review-actions, review-run), quickstart.md

**Tests**: REQUIRED by the constitution (VIII): every user story has tests, and every page state ends with the Hallmark sloplint, accessibility and visual-regression tasks. Within a story, write the tests first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story: US1, US2 and US3 (P1), US4, US5 and US6 (P2), US7 and US8 (P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1 to US8)
- Paths are from the repository root (single Next.js project, `src/` + `tests/`, per plan.md)
- Constitution rules that apply to every task: no token, secret or real GitHub data in the repository (fixtures use invented names); no hardcoded color, font, size or spacing (tokens only; no token or `design.md` change); `src/components/**` and `"use client"` files never import `@/server/*`; `react-markdown` and the AI modules never reach the client bundle; text typed by the user, reported by GitHub or produced by Copilot is shown as plain text, never as markup; the only writes to GitHub are Submit and, inside it, deleting my own pending review, each behind the confirm step; this feature never pushes; Copilot runs only through `startRun` (read-only tools, detached worktree); live checks use only the draft test repository, on my explicit action, and automated tests use fixtures and local repositories only; no new runtime dependency

## Shape of the work

Phase 2 builds the shared base once: the schema and migration, the pure limits and schemas, the GitHub error set, the draft store and, to remove the riskiest change early, the conversion of the diff rows to a client component with **no visible change**. **US1 is the MVP** (a review you can read). US2 and US3 complete the P1 loop (curate, then submit). US4, US5 and US6 build on the draft and the run and are independent of each other; US7 and US8 only need a draft with comment boxes. Pure logic with no database or UI (limits, schemas, matcher, batches, prompt, dedupe, summary, keymap, since-range) can be written in parallel from the start. DraftBox, AiRunPanel, SubmitDialog and `src/app/pr/review-actions.ts` are shared files: tasks that touch them run one after the other, in story order.

## Phase 1: Setup

- [X] T001 Add the shadcn `dialog` component with `npx shadcn@latest add dialog` (components.json already set; the 21st MCP is not used: it needs a browser sign-in this session cannot do, recorded as in features 004 and 006), read the generated src/components/ui/dialog.tsx and replace any literal color, size, radius or font with the project tokens used by src/components/ui/button.tsx; confirm no new package appears in package.json (the `radix-ui` umbrella is already installed)

---

## Phase 2: Foundational (blocks all stories)

- [X] T002 Add the five tables to src/server/db/schema.ts exactly as in data-model.md: `reviewDrafts`, `draftComments`, `reviewRuns`, `findingOutcomes`, `activityEntries` (FKs, defaults, check constraints for mode, state, source, side, severity, delete_reason, verdict, submit_state, kind; unique `(node_id, github_comment_id)` where not null; index `(node_id, id)`); update the header comment of the file to point at specs/007-ai-review-line-comments/data-model.md
- [X] T003 Run `npx drizzle-kit generate --name review_drafts` to create drizzle/0004_review_drafts.sql and its meta files; open the SQL and add by hand the checks drizzle cannot express (`mode = 'self'` implies `verdict is null`; `state = 'closed_readonly'` implies `closed_at is not null`; `state = 'submitted'` implies `submitted_at is not null`; `delete_reason` only with `state = 'deleted'`; `suggestion` only with `side = 'RIGHT'`); run `npm run db:migrate` twice against the local database to prove it is repeatable
- [X] T004 Add tests/integration/review-migration.test.ts (pattern of tests/integration/rules-migration.test.ts): the five tables and indexes exist after migrate; every check constraint of data-model.md refuses a bad row; deleting a draft cascades to its comments; deleting a run sets `run_id` to null on comments; `finding_outcomes` and `activity_entries` have no foreign key to any PR table; migrating twice changes nothing
- [X] T005 [P] Create src/lib/review/limits.ts exporting the constants of research.md R18 (`MAX_INSTRUCTION` 1000, `MAX_COMMENT` 60000, `MAX_SUMMARY` 20000, `MAX_SCOPE_FILES` 500, `BATCH_DIFF_CHARS` 60000, `MAX_BATCHES` 40, `POLL_MS` 1500, `CLOSED_DRAFT_DAYS` 30), `DEFAULT_VERDICT = "COMMENT"`, `VERDICTS`, `DELETE_REASONS` (`wrong`, `not_relevant`, `duplicate`, `too_minor`) and the plain-English label of each reason
- [X] T006 [P] Create src/lib/review/schema.ts with the Zod schemas and types of data-model.md "View models" (`DraftCommentView`, `DraftView`, `RunStatusView`, `SubmitPreview`), the `TOKEN_LIKE` refinement used by `prDetailSchema`, `suggestion` only with `RIGHT`, `startLine <= line`, `body` non-empty after trim, `path` passing `safeRelativePath`
- [X] T007 [P] Create src/lib/review/actions.ts with the Zod input schema of every action in contracts/review-actions.md, the result type `ReviewActionResult<T>` (`{ ok: true } & T` or `{ ok: false, code, message }`), the closed failure-code list and `failure(code)` with one plain sentence per code, in the style of src/lib/pr/actions.ts
- [X] T008 [P] Add unit tests tests/unit/review/limits.test.ts, tests/unit/review/schema.test.ts and tests/unit/review/actions.test.ts: every limit at and one over its boundary, each view model accepts a good value and refuses a token-shaped string, a suggestion on LEFT, a reversed range, an empty body and an unsafe path, every action input refuses unknown keys and an oversized string
- [X] T009 Extend src/lib/ai/anchor.ts with `anchorsFromFiles(files: { path; previousPath; patch }[]): Anchors` built on `parsePatch` (research R5), so the same `isAnchored` can validate against the files GitHub returned; keep `parseDiffAnchors` and `isAnchored` unchanged; add tests/unit/review/anchors-from-files.test.ts proving it agrees with `parseDiffAnchors` for the same diff (added, removed, context, renamed, deleted file, binary file with no patch, a range across two hunks)
- [X] T010 Add the new error codes `review_rejected`, `access_denied` and `outcome_unknown` to `ErrorCode` in src/lib/inbox/messages.ts with a plain sentence and a next step each (never GitHub's text), add them to `GithubErrorCode` and `isGithubErrorCode` in src/server/github/errors.ts, and add `toWriteError(error, now)` there: the classifier table of contracts/github-review-operations.md (a thrown error with no response after the request started is `outcome_unknown`, not `network`); extend tests/contract/github/errors-and-guards.test.ts with one case per row of that table and a check that no message, URL or header of GitHub is kept
- [X] T011 Extract the paged `readFiles` of src/server/github/operations/pr-detail.ts into src/server/github/operations/files.ts and export `fetchPrFiles(client, ref)` from it, with no change of behaviour for `fetchPrDetail` (same 30-page cap, same Zod parse, same `GithubError` mapping); tests/contract/github/pr-files.test.ts and pr-detail*.test.ts must pass unchanged
- [X] T012 Create src/server/review/store.ts with the database access every story shares: `getDraft(nodeId)` (draft with its comments as `DraftView`, hiding nothing), `ensureDraft(nodeId, ref, mode)` (creates the draft; if a `submitted` draft exists for the PR, deletes it and its comments first, data-model.md "State transitions"), `insertComments(nodeId, rows)` and `bumpVersion` helpers that raise a typed `conflict` on a version mismatch; every write is one transaction, strings pass `stripControl` and the limits of src/lib/review/limits.ts
- [X] T013 Create src/server/review/activity.ts exporting `recordActivity(db, entry)` for the four kinds of data-model.md `activity_entries` and `recordFindingOutcome(db, row)`; refuse (throw, caught by the caller) an entry whose `detail` contains a token-shaped string; add tests/integration/review-store.test.ts covering `ensureDraft` replacing a submitted draft, version conflicts, control characters stripped, and both record functions including the token refusal
- [X] T014 Convert the rows of src/components/sections/pr/DiffTable.tsx into a client component src/components/sections/pr/DiffRows.tsx (research R9): DiffTable stays a server component that parses the patch and renders every existing thread with the existing server `ThreadBox`, then passes the hunks and a `Record<anchorKey, ReactNode>` of ready thread nodes to `DiffRows`, which renders the same unified and split markup, classes, ids (`idPrefix`), sticky thread rows and `data-*` attributes as today; no behaviour or look changes in this task; keep `react-markdown` out of the client (DiffRows imports no Markdown)
- [X] T015 Run the existing suites that guard the diff after the previous task: `npm run test:unit`, `npm run check:bundle` (react-markdown still absent from the client bundle), and `npx playwright test tests/e2e/pr-files.spec.ts tests/e2e/pr-hostile.spec.ts tests/e2e/pr-panel.spec.ts tests/e2e/keyboard.spec.ts tests/e2e/inp.spec.ts`; fix any difference in DiffRows, not in the tests
- [X] T016 Create src/components/sections/review/DraftProvider.tsx (client): a context holding the draft of the PR (initially from the server as `DraftView | null`), split by file path so an edit re-renders one file, exposing `useDraft()` with `commentsAt(path, side, line)`, `commentsOf(path)`, `all()`, and an `apply(change)` reducer used by the actions of later stories; mount it in src/app/pr/[owner]/[repo]/[number]/page.tsx around the frame with the live `headOid` of the page's detail (exposed as `useDraft().headOid`, sent by the add and re-anchor actions) and the draft read by `getDraft` (null when none or when the database is unavailable, logged with `logSafe`), and let `DiffRows` call `commentsAt` (render nothing yet)

**Checkpoint**: schema, migration, shared pure code, the GitHub error set, the draft store, and the client diff rows exist and the existing PR view behaves exactly as before; the stories can start.

---

## Phase 3: User Story 1 - Review a PR with AI and see the findings on the code (Priority: P1) 🎯 MVP

**Goal**: the run panel, the run in the PR's worktree, and the findings shown inline and in a side panel as a local draft; nothing is sent to GitHub.

**Independent Test**: with the fake Copilot and a fixture PR, press Review with AI; every valid finding appears under its line with severity, rule, explanation, text and suggested change, bad findings are dropped and counted, the side panel lists them, the draft survives a reload, and no write request reaches GitHub (spec US1; quickstart steps 1 to 3).

- [X] T017 [P] [US1] Add unit tests tests/unit/rules/match.test.ts (`*`, `**`, `?`, plain segments, empty scope matches everything, case-sensitive, hostile patterns never throw or hang) and tests/unit/review/batches.test.ts (PR order, budget boundary, a file larger than the budget alone and marked truncated, the 40-batch cap and the "limit to selected files" result)
- [X] T018 [P] [US1] Add unit tests tests/unit/review/review-prompt.test.ts (section order, numbered old/new lines, CHANGED/CONTEXT marks, rules filtered by batch scope, 6 KB cut, untrusted-data block, "no rules apply" text, hostile text in title, description, instruction and rule text stays inside the data block) and tests/unit/review/partition-anchors.test.ts (each drop reason, order of checks, nothing unchecked kept, never the model's text in a reason)
- [X] T019 [P] [US1] Add unit tests tests/unit/review/rule-mapping.test.ts (title match trimmed and case-insensitive, unknown rule becomes general practice) and tests/unit/review/dedupe.test.ts (same path, side, line and rule skipped against existing and deleted comments)
- [X] T020 [P] [US1] Add tests/unit/review/similar.test.ts (overlap on the same side only, outdated threads ignored, ranges) and tests/unit/review/run-status.test.ts (the `RunStatusView` mapping of 005's closed failure reasons plus `nothing_usable`, `interrupted` and `preflight`, each with a sentence and a next step)
- [X] T021 [US1] Add tests/integration/review-run.test.ts (it needs the database; it moved from tests/ai) with the fake Copilot (tests/support/fake-copilot.mjs gets review answers) and local temporary repositories: a three-finding answer with one line outside the diff keeps 2 and drops 1 with its reason; a structurally bad answer fails the whole batch and saves nothing; a worktree-modifying run fails the batch and undoes the change; a run in three batches where batch 2 fails keeps batches 1 and 3, names batch 2's files in `failed_batches`, and `retryFailedBatches` starts a new run row (`retry_of`) over only those files; a cancel after batch 1 keeps its findings; a model-less start is refused; findings are inserted with `anchored_oid`, rule snapshots and `original_*` copies; `cliVersion` and `cliPath` are stored on the run row
- [X] T022 [US1] Update tests/ai/answer.test.ts, tests/ai/output-schema.test.ts and tests/ai/hostile-input.test.ts for the amendment (research R4): structure errors still reject the whole answer; findings outside the diff, an unsafe path, a path the PR did not change or a path outside the worktree are dropped one by one and listed; the hostile cases still reach the child as data and never become a finding outside the diff
- [X] T023 [US1] Add the contract test tests/contract/github/review-target.test.ts for `fetchReviewTarget` on new hand-written fixtures tests/fixtures/github/post-graphql-reviewtarget-*.json (open, ended, fork PR with a different head repository, token-shaped string refused): returns a valid `PrTarget` whose `cloneUrl` is the base repository's, sends only a GraphQL `query`, maps errors to `GithubError`; the same file covers `fetchReviewThreads` (only a GraphQL `query`, threads paged, an unknown PR mapped to `GithubError`) on `tests/fixtures/github/post-graphql-reviewthreads.json`
- [X] T024 [US1] Add tests/integration/review-run-store.test.ts: a `review_runs` row moves `running` to `done`, `failed` and `cancelled`; a `running` row with no live handle is reported `failed: interrupted` by the status reader; a second start on the same PR is refused while one is running
- [X] T025 [US1] Add tests/e2e/pr-review-run.spec.ts on the fixture stack (the stack uses canned review dependencies, see the stack task below): panel pre-ticks the rule sets of the Effective rules preview and the Review default; the button is disabled with a link to Setup → Models, Repositories or Connections when something is missing; progress and Cancel; findings under their lines with source label, severity as text, rule and suggested change; dropped-findings notice; "no rules applied" notice; side panel jump; reload keeps the draft; the fixture server's log shows no write
- [X] T026 [US1] Extend tests/e2e/pr-hostile.spec.ts (spec FR-040, SC-009) with a seeded hostile draft added to the fixture stack: finding and own-comment text, explanation and rule title containing HTML tags, `<script>`, Markdown links and images, `javascript:` URLs, control characters and token-shaped strings must appear as plain text, create no element, link, image or handler, and no token-shaped string reaches the page or the stored row
- [X] T027 [P] [US1] Create src/lib/rules/match.ts (research R13): `matchesScope(path, patterns: string[]): boolean` for the patterns `normalisePattern` accepts, iterative (no regex backtracking), empty list matches every path
- [X] T028 [P] [US1] Create src/lib/review/batches.ts (`splitIntoBatches(files, budget, max)` returning batches, `partialFiles` and `overflow`) and src/lib/review/dedupe.ts (`isDuplicateFinding`) and src/lib/review/rule-mapping.ts (`mapRule(rule, applied)`) and src/lib/review/similar.ts (`findSimilarThread(finding, threads)`), all pure
- [X] T029 [US1] Create src/lib/ai/review-prompt.ts (pure): `buildReviewPrompt({ pr, rules, instruction, files, truncated })` producing the four sections of contracts/review-run.md in order, with numbered old/new lines on every diff row and PR text, rule text and the instruction only inside the untrusted-data block; export the schema description the task section quotes
- [X] T030 [US1] Amend the validation in src/lib/ai/anchor.ts and src/server/ai/answer.ts per research R4: replace `checkReviewAnchors` by `partitionReviewAnchors(output, anchors) -> { kept, dropped }`, drop (not reject) a finding whose worktree path check fails, return the `ReviewAnswer` of contracts/review-run.md from `validateAnswer("review", ...)`, and update src/server/ai/copilot-run.ts and src/lib/ai/types.ts so `AiRunResult.output` for a review carries `dropped`; structural errors still return `invalid_output`
- [X] T031 [US1] Add an "Amendment (feature 007)" section to specs/005-copilot-cli-spike/decision-record.md describing the relaxed rule (bad findings dropped one by one, structure errors still fatal, the `ReviewAnswer` shape) and update its "Not proven" list as each point is proven in the live proof task of the final phase
- [X] T032 [US1] Add `fetchReviewTarget(client, ref)` in src/server/github/operations/review.ts (contracts/github-review-operations.md: one GraphQL `query`, Zod-parsed, `PrTarget` built with `prTargetSchema`, ended PRs returned as `{ kind: "ended" }`), and `fetchReviewThreads(client, ref)` (a GraphQL `query` of `reviewThreads` only, reusing the `THREAD_FIELDS` exported from pr-detail.ts, paged to 5 pages), export both from src/server/github/index.ts, add both names to tests/unit/github/exports.test.ts, and add the new fixtures of the contract test
- [X] T033 [US1] Create src/server/review/preflight.ts (`preflightReview()`: `checkCopilot`, the repos-folder check, `loadModelSettings`/`modelFor("review", ...)`, `loadRuleSetViews`; returns `{ ok }` or the first missing item with the Setup link, research R1) and src/server/review/active-runs.ts (the process-local map of run handles with `register`, `cancel`, `isLive`)
- [X] T034 [US1] Create src/server/review/run.ts with a `ReviewDeps` seam (as `LoadDeps` in src/server/pr/load.ts) and `startReviewJob(input, deps)` implementing the orchestration of contracts/review-run.md steps 1 to 8 for range `whole` only (the US5 task adds `since_last`): target (an ended PR calls `closeDraft` and answers `pr_ended`) and `fetchReviewThreads` for `findSimilarThread`, files, `ensureWorktree` with progress into the run row, `computeAnchors`, `splitIntoBatches`, per batch `buildReviewPrompt` and `startRun({ kind: "review" })`, `validateAnswer`, dedupe and insert into `draft_comments` (creating the draft with `ensureDraft`), counts and stage on the run row, `nothing_usable`, cancel, failed batches recorded in `failed_batches` (the run continues with the next batch), and `recordActivity` for `clone` and `worktree_prepared` with the 005 audit fields; the default `ReviewDeps` use the real modules, the fixture stack uses canned ones
- [X] T035 [US1] Create the status reader and route: src/lib/review/run-status.ts (pure: the sentence and next step for each of 005's closed failure reasons plus `nothing_usable`, `interrupted` and `preflight`, used by status.ts and tested by run-status.test.ts), src/server/review/status.ts (`readRunStatus(id)` with the interrupted rule of research R2) and src/app/api/review/runs/[id]/route.ts (`GET`, Zod-checked id, `RunStatusView` JSON, loopback only like the other routes, no model text or machine path in the payload)
- [X] T036 [US1] Create src/app/pr/review-actions.ts with `getRunPanel`, `startReviewRun`, `cancelReviewRun` and `retryFailedBatches` per contracts/review-actions.md (an ended PR answers `pr_ended`) (Zod in, `ReviewActionResult` out, `logSafe`, one run per PR, `mode` must agree with the PR author, a client-supplied owner/repo/number is re-checked against the live target), writing only the local database
- [X] T037 [US1] Create src/components/sections/review/AiRunPanel.tsx and RunProgress.tsx (client): model `Select` limited to the ticked models with the Review default pre-selected, rule-set `Checkbox` list of every enabled set, pre-ticked from the Effective rules preview, optional instruction `Textarea` with its limit shown, optional "limit to these files" list, the button, stages and batch count with Cancel, polling `GET /api/review/runs/[id]` every `POLL_MS` and `router.refresh()` once on a terminal status, the "no rules applied" and dropped-findings notices, the failed-batches notice naming the failed files with a **Retry failed batches** button (`retryFailedBatches`), plain failure messages with the Setup link; re-attach to a running run on reload; mount it in the page above the tabs; no resolve control
- [X] T038 [US1] Extend DraftProvider and DiffRows to show findings: create src/components/sections/review/DraftBox.tsx (read-only for now: source label "AI suggestion", severity as text, rule or "general practice", explanation, plain-text body with line breaks, suggestion through the existing `SuggestionBlock`, "similar thread exists" link) styled with the `source-ai` tokens, placed under its line (or the end line of a range) by `commentsAt`, with `id`/`data-comment-id` for jumping; handle stale and not-anchored as later stories add them
- [X] T039 [US1] Create src/components/sections/review/FindingsPanel.tsx and add it as a second tab of the existing side panel (src/components/sections/pr/ThreadPanel.tsx, PrFrame jump targets): lists every active comment with file, line, severity and rule, selecting one jumps to its box (opening the `<details>` around it as PrFrame already does); counts shown; empty state is a sentence
- [X] T040 [US1] Fixture stack support: add the canned `ReviewDeps` for the fixture stack in tests/support (a recorded review answer for the fixture PRs, no git, no Copilot) selected by the fixture stack's environment, add the review-target, files and reviews read routes to tests/support/github-fixture-server.ts and the fixture JSON they need, and add a seeded rule set, ticked model and defaults so the panel is usable in scripts/fixture-stack.ts
- [X] T041 [US1] Update docs: the module README src/server/github/README.md (`fetchReviewTarget`, `fetchPrFiles`; the read-only statement is reworded in the US3 task) and add `fetchReviewTarget` to the surface list
- [X] T042 [US1] (sloplint gate and axe pass in both themes; the visual baselines of the new states are created in the Polish task, they need the pinned Podman image) Page quality gates for the PR page with findings: add a seeded draft state to scripts/pr-pages.mjs and tests/e2e/helpers/views.ts (keep tests/unit/tooling.test.ts passing), run `node .claude/skills/hallmark/scripts/sloplint.mjs <page> --render` for it (zero FAIL; fix or waive each REFLEX in writing in this file under the task), run axe and a keyboard pass on it in tests/e2e/a11y.spec.ts (the panel, a finding box, `:focus-visible`, reduced-motion for the progress bar), and add the state to the visual tests at 375px, 768px and 1280px in tests/e2e/visual-review.spec.ts (@visual)

**Checkpoint**: a user can run a review and see rule-backed findings inline as a draft; User Story 1 works on its own.

---

## Phase 4: User Story 2 - Edit, delete or add comments in the draft (Priority: P1)

**Goal**: edit in place, delete with a one-click reason and restore, add my own comments on a line or range, all saved as I go, plus what happens to a draft when its PR closes.

**Independent Test**: in a draft of four findings edit one, delete one as "duplicate", delete one with no reason, add my own on a context line and on a changed line, restart the app and see exactly those changes, restore one and see it return with its edit; mark the PR merged and see its unsent draft read-only in Drafts of closed PRs (spec US2; quickstart steps 4 and 13).

- [X] T043 [P] [US2] Add tests/integration/review-store.test.ts cases (same file as the foundation tests, new `describe`): `editComment` sets `edited` only when the text differs from `original_*`; `deleteComment` with and without a reason writes the `finding_outcomes` row for an AI comment and none for my own; `restoreComment` removes that row and keeps the edit; `addComment` refuses a line not in the live diff of the `headOid` sent, answers `head_moved` when the live head differs, works for a PR with no cached copy, and refuses a suggestion on LEFT; a version mismatch raises `conflict` and changes nothing; two concurrent edits cannot both win
- [X] T044 [P] [US2] Add tests/integration/review-lifecycle.test.ts: `closeDraft` keeps a draft with unsent active comments as `closed_readonly` with `closed_at`, deletes one with none; `reconcileDrafts` marks drafts whose PR the fake `fetchPrStates` reports merged or closed and leaves a draft whose PR is merely absent from the lists; `purgeClosedDrafts` deletes only drafts older than 30 days from `closed_at` and never touches `finding_outcomes`; a read-only draft refuses every edit with `read_only`; `replaceInbox` (hiding a repository) never deletes a draft
- [X] T045 [P] [US2] Add the contract test tests/contract/github/pr-states.test.ts for `fetchPrStates` (batches of at most 50 ids, GraphQL `query` only, merged and closed mapped, unknown node ignored)
- [X] T046 [US2] Add tests/e2e/pr-review-draft.spec.ts: edit in place and the keep-or-discard prompt on leaving; delete with each of the four reasons and with none; the deleted list and restore; **+** on a line and a shift-selected range opens the composer; empty text and a suggestion on a deleted line are refused with the field named; everything survives a reload; two tabs editing the same comment show the conflict message; with GitHub unreachable (the stored copy) the draft is still shown and editable while Review with AI and Submit say they need GitHub; and tests/e2e/drafts-closed.spec.ts for the inbox link, the read-only list with copyable text, Discard, and an empty state sentence
- [X] T047 [US2] Implement in src/server/review/store.ts: `editComment`, `deleteComment`, `restoreComment`, `addComment` and `reanchorComment` (research R22: each takes the `headOid` of the diff being viewed, reads the PR live with `fetchReviewTarget` and `fetchPrFiles`, answers `head_moved` when the live head differs, validates with `anchorsFromFiles` and `isAnchored`, never uses the cached copy, sets `anchored_oid` to `headOid`), `setDraftFields`, `discardDraft`, all version-checked and refusing a non-`open` draft with `read_only`; create src/server/review/outcomes.ts with the rules of data-model.md for `finding_outcomes` (written on delete and dismiss, removed on restore, `left_unposted` on discard)
- [X] T048 [US2] Add the draft actions to src/app/pr/review-actions.ts (`addComment`, `editComment`, `deleteComment`, `restoreComment`, `reanchorComment`, `setDraftFields`, `discardDraft`) with the inputs, results and failure codes of contracts/review-actions.md; `addComment` and `reanchorComment` also read the PR live and answer `head_moved` or `pr_ended`; the others never talk to GitHub
- [X] T049 [US2] Add `fetchPrStates(client, nodeIds)` to src/server/github/operations/review.ts (one GraphQL `query` of `nodes(ids:)`, at most 50 ids per call), export it and add it to tests/unit/github/exports.test.ts
- [X] T050 [US2] Create src/server/review/lifecycle.ts with `closeDraft`, `reconcileDrafts`, `purgeClosedDrafts`, `listClosedDrafts` (research R11); call `closeDraft` in the `ended` branch of src/server/pr/load.ts before `deleteForRef`, call `reconcileDrafts` and `purgeClosedDrafts` from the end of the run in src/server/inbox/fetch-run.ts (read-only GitHub, errors logged and never failing the fetch) and `purgeClosedDrafts` once at start-up in src/instrumentation.ts
- [X] T051 [US2] Make DraftProvider optimistic: `apply` updates the file's slice at once, the action runs, the server's `DraftView` fragment replaces it, a `conflict` re-reads the draft and shows the message; in src/components/sections/review/DraftBox.tsx add Edit (in-place `Textarea` for the text, a suggestion toggle only on RIGHT, Save and Cancel, the character limit shown, a keep-or-discard prompt on leaving with unsaved text and the browser's own prompt on reload), the `edited` mark and Delete
- [X] T052 [US2] Create src/components/sections/review/DeleteReasons.tsx (the four reasons as buttons plus Skip, focus returns to the next box) and the deleted list in FindingsPanel with Restore; deleted comments leave the diff and the counts update; the same operation serves my own comments
- [X] T053 [US2] Create src/components/sections/review/Composer.tsx and add the **+** `<button>` (accessible name "Add a comment on line N") to the line-number cells in DiffRows: click opens the composer under the line, shift-click on a second line selects a range on the same side, the composer has text, an optional suggestion (RIGHT only) and Save/Cancel, errors name the field; it sends the `headOid` of the diff being viewed, and a `head_moved` answer reloads the diff and asks me to click again; the new comment is shown with the `source-mine` tokens
- [X] T054 [US2] Create src/app/drafts/page.tsx and src/components/sections/review/ClosedDrafts.tsx (`listClosedDrafts`, each draft with owner/repo/number, when it closed, days left, its comments as selectable plain text, and a Discard button calling `discardDraft` after a confirm naming the count), add the link "Drafts of closed PRs (n)" to src/components/sections/inbox/InboxHeader.tsx only when n > 0, and add `/drafts` to scripts/pr-pages.mjs and tests/e2e/helpers/views.ts
- [X] T055 [US2] Page quality gates for the draft states and `/drafts`: sloplint `--render` for `/drafts` and the PR page with an edited, a deleted and an own comment (zero FAIL, REFLEX fixed or waived in writing), axe and keyboard checks (composer, reasons, Discard confirm) in tests/e2e/a11y.spec.ts, visual tests at 375px, 768px and 1280px in tests/e2e/visual-review.spec.ts

**Checkpoint**: a draft can be curated and keeps every change; closed PRs keep unsent work read-only; User Stories 1 and 2 work together.

---

## Phase 5: User Story 3 - Submit the draft as one GitHub review (Priority: P1)

**Goal**: preview, choose a verdict, draft a summary, validate against the live diff, and post one review in one request; never twice.

**Independent Test**: against the fixture server, submit three comments with Request changes and a summary: exactly one `POST …/reviews` with the previewed content, an activity entry, the draft kept until accepted; a rejecting fixture leaves the draft intact; a connection reset is reconciled before another submit (spec US3; quickstart steps 5, 6 and 9).

- [X] T056 [P] [US3] Add the contract tests tests/contract/github/review-writes.test.ts (exactly one `POST /repos/{o}/{r}/pulls/{n}/reviews` with `commit_id`, `event`, `body`, `comments[]` including `start_line`/`start_side` for a range and the suggestion block inside `body`; `DELETE …/reviews/{id}` only, 404 is success; 422 to `review_rejected`, 403 with rate-limit headers to `rate_limited` with `retryAt`, other 403 to `access_denied`, a socket reset to `outcome_unknown`; pre-request refusals: bad `commitId`, unanchored comment, over-long body, `REQUEST_CHANGES` with nothing to say, empty `COMMENT`) on the new fixtures `post-pulls-reviews-created.json` and `post-pulls-reviews-422.json`; split tests/contract/github/read-only.test.ts so `fetchPrDetail` stays proven read-only and the new file allows exactly the two write routes
- [X] T057 [P] [US3] Add tests/integration/review-submit.test.ts with a fake client: success writes the activity entry, one `finding_outcomes` row per AI comment (`posted` or `left_unposted`) and marks the draft `submitted` with a `https://github.com/` link in one transaction; `head_moved` returns a fresh preview and sends nothing; `blocked` names each comment and sends nothing; a definite failure returns `submit_state` to `idle` with the draft untouched; `outcome_unknown` stays `unknown` and disables Submit; `reconcileSubmit` finds a matching review (time window, commit, comment count) and treats it as accepted, or after the window frees Submit; a `sending` row older than 5 minutes is read as `unknown`; two concurrent submits send one request; a `self` draft is refused with `not_submittable`; an ended PR makes `prepareSubmit` and `submitReview` answer `pr_ended` after `closeDraft` and send nothing
- [X] T058 [P] [US3] Add tests/unit/review/summary.test.ts (counts by severity, one line per file up to five files, no signature or footer, within the limit) and tests/unit/review/submit-preview.test.ts (verdict rules: `REQUEST_CHANGES` needs a summary or a comment, empty draft allows only `APPROVE`, deleted comments counted and left out)
- [X] T059 [US3] Add tests/e2e/pr-review-submit.spec.ts: the confirm step lists the exact texts, positions, deleted count, verdict (default Comment) and summary with Draft a summary; the fixture log has no write before Confirm and exactly one `POST …/reviews` after, with the previewed content and no footer; a head that moved shows the possibly-out-of-date warning and a re-run; a comment whose line vanished blocks Submit until re-anchored or dropped; a 422, a rate limit and a lost token each show a plain message with the draft intact; after a reset the page reconciles before allowing another submit; the dialog is keyboard-operable and Confirm cannot be pressed twice; a PR merged while the dialog is open answers `pr_ended`, disables Run and Submit and turns the draft read-only without a reload
- [X] T060 [US3] Add `createReview` and `deletePendingReview` to src/server/github/operations/review.ts per contracts/github-review-operations.md (pre-request validation with `isAnchored`, the limits and the verdict rules; the exact previewed text; no retry; `toWriteError`), export them, update tests/unit/github/exports.test.ts, and rewrite the "Read-only" bullet of src/server/github/README.md and the header comment of src/server/github/index.ts to say that two routes write and why (this spec)
- [X] T061 [P] [US3] Create src/lib/review/summary.ts (`draftSummary(comments)`) and src/lib/review/submit-preview.ts (`verdictOptions`, `blockedComments`), pure
- [X] T062 [US3] Create src/server/review/submit.ts (`prepareSubmit`, `submitReview`) with the pipeline of contracts/github-review-operations.md "Order inside a confirmed submit", an ended PR found by `fetchReviewTarget` calls `closeDraft` and answers `pr_ended`, the in-process per-PR guard plus `submit_state`, one transaction on success (draft `submitted`, outcomes, `review_submitted` activity entry with the counts by source, run ids, model, `cliVersion`, `cliPath`, review link, `replacedPending`), and src/server/review/reconcile.ts with `reconcileSubmit` and the 5-minute rule of research R8; add `findSubmittedReview` to src/server/github/operations/review.ts
- [X] T063 [US3] Add `prepareSubmit`, `submitReview` and `reconcileSubmit` to src/app/pr/review-actions.ts with their inputs, results (`head_moved`, `blocked`, GitHub codes) and failure texts
- [X] T064 [US3] Create src/components/sections/review/SubmitDialog.tsx (client, on the shadcn `dialog`): Submit review button in the panel (shown only for a `review` draft that is `open`), the list of every comment with file, line or range, side, exact text and suggested change, the deleted count, verdict radio group, summary `Textarea` with Draft a summary and the limit shown, the blocked list with Re-anchor and Drop, the stale warning with Re-run, plain error messages, Confirm disabled while sending, success state with the review link; autosave of verdict and summary through `setDraftFields`; add the "waiting to learn whether GitHub accepted the review" state shown while `submit_state` is not `idle`, with the reconcile call on mount
- [X] T065 [US3] Page quality gates for the Submit dialog states: sloplint `--render` on the PR page with the dialog open (add the state to scripts/pr-pages.mjs and tests/e2e/helpers/views.ts), axe and focus-trap/focus-return checks plus a keyboard-only submit in tests/e2e/a11y.spec.ts, visual tests of the dialog at 375px, 768px and 1280px in tests/e2e/visual-review.spec.ts

**Checkpoint**: a curated draft can be posted as one review and a failure never loses or duplicates anything; the P1 stories are complete.

---

## Phase 6: User Story 4 - Pick up a pending review I started on github.com (Priority: P2)

**Goal**: load my GitHub pending review into the draft, and replace it on submit.

**Independent Test**: with a fixture pending review of two comments, open the PR, edit one, delete one, add one, submit, and see `DELETE` then one `POST`; with a failing `POST`, the draft still holds every comment (spec US4; quickstart step 8).

- [X] T066 [P] [US4] Add the contract test tests/contract/github/pending-review.test.ts for `fetchPendingReview` (only my `PENDING` review, comments paged, outdated comments returned with `line: null`, only `GET`) on new fixtures `get-pulls-reviews-pending.json` and `get-pulls-review-comments-pending.json`
- [X] T067 [P] [US4] Add tests/integration/review-pending-sync.test.ts: first sync inserts `github_pending` comments with `github_comment_id`; a second sync does not duplicate; my local edit is kept and GitHub's different text sets `changed_on_github`; a comment gone from GitHub sets `missing_on_github`; a failed submit after the pending review was deleted leaves every comment in the draft; the pending review's summary is offered only when mine is empty
- [X] T068 [US4] Add tests/e2e/pr-review-pending.spec.ts: imported comments labelled "from GitHub pending review" and visually distinct; edit and delete behave like any comment with no request to GitHub; the confirm step says the pending review will be replaced (also when I deleted all of them); the fixture log shows `DELETE` then `POST`; a changed pending review shows the difference at Submit; no pending review shows nothing about it
- [X] T069 [US4] Add `fetchPendingReview` to src/server/github/operations/review.ts per the contract, export it and add it to tests/unit/github/exports.test.ts
- [X] T070 [US4] Create src/server/review/pending-sync.ts (`syncPendingReview(draft, pending)` per research R10) and call it from the page load for a PR I did not author when GitHub is reachable (a read failure is logged and the draft is shown as it is); make `prepareSubmit` fetch the pending review again, fill `replacesPending` and `pendingDiffers`, and make `submitReview` delete it only inside the confirmed submit and write the `pending_review_deleted` activity entry
- [X] T071 [US4] Show the `github_pending` source and the `changed_on_github` / `missing_on_github` flags in DraftBox (the `source-github` tokens, text labels not colour alone) and the replace notice and the difference list in SubmitDialog; extend the fixture server with a pending-review mode
- [X] T072 [US4] Page quality gates for the pending-review states: sloplint `--render`, axe and keyboard check, and visual tests at 375px, 768px and 1280px for the labelled comments and the replace notice (same files as the earlier gate tasks)

**Checkpoint**: a pending review on GitHub is never silently dropped or duplicated.

---

## Phase 7: User Story 5 - Re-review changes since my last review, and handle a PR that moved (Priority: P2)

**Goal**: the since-last-review choice, staleness marks, not-anchored comments with re-anchor, and the keep-or-start-over choice on a re-run.

**Independent Test**: on a fixture PR whose last review of mine points at an earlier commit, "Only changes since my last review" is the default and findings stay on lines changed since; when the head moves again findings are marked possibly out of date and a comment on a vanished line blocks Submit until re-anchored (spec US5; quickstart step 7).

- [X] T073 [P] [US5] Add the contract test tests/contract/github/review-context.test.ts for `fetchReviewContext` (my newest non-pending review only, other people's and pending reviews ignored, compare `ahead`/`identical` usable, `diverged`, `behind` and 404 not usable) on new fixtures `get-compare-*.json`
- [X] T074 [P] [US5] Add tests/unit/review/since-range.test.ts (a finding is kept only if it is a RIGHT line added or changed since the last review and anchored in the PR diff; LEFT findings are dropped with `since_range`) and tests/unit/review/staleness.test.ts (`stale` when `anchored_oid` differs from the head; `notAnchored` from `anchorsFromFiles` and `isAnchored`)
- [X] T075 [P] [US5] Add tests/ai/review-since-last.test.ts with local repositories: a since-last run diffs `<lastOid>` to the head, keeps only the changed RIGHT lines, drops the rest with `since_range`, and fails clearly when the commit is missing from the worktree
- [X] T076 [US5] Add tests/e2e/pr-review-rereview.spec.ts: the choice and its default and the commit named; no choice when I never reviewed; only the whole PR when the commit is gone; stale marks on every earlier finding and no automatic change; a not-anchored comment in the side panel, blocked at Submit, re-anchored or dropped; keep-or-start-over on a re-run never removes my own, pending or edited comments and never re-adds a deleted finding
- [X] T077 [US5] Add `fetchReviewContext` to src/server/github/operations/review.ts (reviews paged to 5 pages, then the compare call, research R6), export it and add it to tests/unit/github/exports.test.ts; extend `getRunPanel` with `sinceLast: { available, lastOid, reason }`
- [X] T078 [US5] Create src/lib/review/since-range.ts (`sinceRangeFilter`) and src/lib/review/staleness.ts (`markStale`, `markNotAnchored`), and use the first in src/server/review/run.ts for `range: "since_last"` (`git diff <lastOid> <headOid>` in the worktree, `since_range` drops, a missing commit fails with the sentence of the spec); compute `stale` and `notAnchored` when the page builds the `DraftView`, from the live head and `anchorsFromFiles(detail.files)`
- [X] T079 [US5] Implement `restart` (research R19) in `startReviewRun`/run.ts: "Keep earlier findings" adds only new ones, "Start the AI part over" removes unedited `ai` comments of earlier runs and records `replaced` outcomes, and never touches `mine`, `github_pending` or edited comments
- [X] T080 [US5] UI: in AiRunPanel add the range choice (default since last review when usable, text naming the commit), the keep-or-start-over choice when a draft has findings, and in the Files changed header the line "Reviewing changes since <short oid>"; in DraftBox and FindingsPanel add the "possibly out of date" and "not anchored" marks (text, not colour alone) and a Re-anchor control that picks another line of the current diff and calls `reanchorComment` with the live `headOid`; SubmitDialog already lists the blocked ones
- [X] T081 [US5] Page quality gates for the re-review and stale states: sloplint `--render`, axe and keyboard check, and visual tests at 375px, 768px and 1280px (same files as the earlier gate tasks)

**Checkpoint**: second-round reviews only cover what changed, and a moved PR can never post against an outdated diff.

---

## Phase 8: User Story 6 - Self-review my own PR before asking for review (Priority: P2)

**Goal**: the same run on my own PR with findings only for me, never posted.

**Independent Test**: on a fixture PR authored by me, run Self-review; findings appear marked "only for me"; no Submit anywhere; a dismissal with a reason survives a restart; no write reaches GitHub (spec US6; quickstart step 10).

- [X] T082 [P] [US6] Add tests/integration/review-self.test.ts: a `self` draft has no verdict or summary, refuses `prepareSubmit` and `submitReview` with `not_submittable`, dismiss writes the `dismissed` outcome with its reason, restore removes it, and starting a `review` run on my own PR or a `self` run on someone else's is refused
- [X] T083 [P] [US6] Add tests/e2e/pr-self-review.spec.ts: my PR shows Self-review and not Review with AI; findings marked "only for me, never posted"; there is no Submit, verdict or add-to-GitHub control anywhere on the page; dismiss with a reason and restore; stale marks after the head moves; the same model, rule set and instruction controls as on a reviewed PR; no Fix with AI is shown; the fixture log shows no write
- [X] T084 [US6] Implement the `self` mode end to end: `startReviewRun` derives the mode from the PR author and refuses a mismatch, `ensureDraft` creates a `self` draft with no verdict, the store refuses submit-related fields for it, the outcome for a delete is `dismissed`; in AiRunPanel show the Self-review label and consequence text, in DraftBox the "Only for me, never posted" label and "Dismiss" wording, and render SubmitDialog and the add-comment **+** buttons only for `review` drafts
- [X] T085 [US6] Page quality gates for the self-review states: sloplint `--render` for my seeded PR with findings (add it to scripts/pr-pages.mjs and tests/e2e/helpers/views.ts), axe and keyboard check, visual tests at 375px, 768px and 1280px (same files as the earlier gate tasks)

**Checkpoint**: authors can self-review safely; nothing on their own PR can reach GitHub.

---

## Phase 9: User Story 7 - Turn a comment into a rule (Priority: P3)

**Goal**: Save as rule on any comment box, reusing the Setup rule form.

**Independent Test**: use Save as rule on a finding and on my own comment, choose a set, edit the prefilled fields, save, and find two new rules in Setup → Rule sets while the draft comments are unchanged (spec US7).

- [X] T086 [P] [US7] Add tests/unit/review/prefill-rule.test.ts (title is the first line cut to `MAX_TITLE`, rationale is the text without a suggestion block cut to `MAX_TEXT`, severity of the finding or none for my own comment, the 006 limits applied) and tests/e2e/pr-save-as-rule.spec.ts (dialog prefilled; pick any set or create one; duplicate title in the set refused with the field named; cancel creates nothing; success names the set and leaves the draft comment unchanged; works on an AI, own and GitHub-pending comment)
- [X] T087 [US7] Add `prefillRule({ commentId })` to src/app/pr/review-actions.ts and the pure src/lib/review/prefill-rule.ts it uses; the write is 006's `saveRule` and `createRuleSet` from src/app/setup/rule-sets/actions.ts, unchanged
- [X] T088 [US7] Create src/components/sections/review/SaveAsRuleDialog.tsx (shadcn `dialog` hosting the 006 `RuleForm` from src/components/sections/setup/rules/RuleForm.tsx with prefilled fields, a rule-set `Select` with a "New rule set" choice, no change to RuleForm's behaviour) and add a Save as rule button to every DraftBox state
- [X] T089 [US7] Page quality gates for the Save as rule dialog: sloplint `--render` with the dialog open, axe with focus trap and return, visual tests at 375px, 768px and 1280px (same files as the earlier gate tasks)

**Checkpoint**: reviewing feeds the rule library.

---

## Phase 10: User Story 8 - Work the review from the keyboard (Priority: P3)

**Goal**: next, previous, edit, delete, restore and a `?` list, never firing while typing.

**Independent Test**: in a draft of five findings, using only the keyboard, step through all of them both ways, edit one, delete one with a reason, restore it and open `?`; focus is always visible and typing in a box never triggers a shortcut (spec US8; quickstart step 12).

- [X] T090 [P] [US8] Add tests/unit/review/keymap.test.ts (`j`, `k`, `e`, `d`, `u`, `?` map to actions; ignored with Ctrl, Alt or Meta, in `input`, `textarea`, `select`, `contenteditable` and inside a dialog; no wrap past the ends is reported) and tests/e2e/pr-review-keyboard.spec.ts (the keyboard-only flow of the independent test, focus ring visible, `?` list opens and returns focus, a visible control exists for every action)
- [X] T091 [US8] Create src/lib/review/keymap.ts (pure `actionForKey(event, context)`) and src/components/sections/review/useReviewShortcuts.ts (one `keydown` listener on the Files view that focuses a comment box with `tabindex="-1"`, scrolls it into view with `behavior: "auto"` under reduced motion, opens the `<details>` around it, and runs the same handlers as the buttons, including the reason choice on delete)
- [X] T092 [US8] Create src/components/sections/review/ShortcutHelp.tsx (shadcn `dialog` listing the shortcuts available on this screen, keys in `font-mono`) and a visible "Keyboard shortcuts" button next to the findings tab that opens it, so every action stays reachable without the keyboard
- [X] T093 [US8] Page quality gates for the shortcut list and keyboard states: sloplint `--render` with the list open, axe, visual tests at 375px, 768px and 1280px (same files as the earlier gate tasks)

**Checkpoint**: all eight user stories work.

---

## Phase 11: Polish & cross-cutting

- [X] T094 [P] Update docs/product.md in the same pull request (spec FR-041): add decision D20 (draft comments of a closed PR are kept read-only for up to 30 days, an exception to D18; findings outside the diff are dropped one by one; the GitHub module writes through two REST routes; severity and rule stay in the app and are not posted; the Defaults section has no owning feature yet and verdict defaults to Comment), and align 6.3 and 6.4 with what was built
- [X] T095 [P] Add the cases to tests/integration/token-leak.test.ts for the five new tables (no token-shaped string in any inserted row or in `activity_entries.detail`) and extend tests/ai/secrets-scan.test.ts to cover the new review modules and fixtures
- [X] T096 [P] Add tests/e2e/inp.spec.ts cases for a file of 1,500 rendered diff lines with a draft of 50 comments: INP under 200 ms for adding, editing and deleting a comment, and Lighthouse CI on the PR page in lighthouserc.json (LCP < 2.5 s, CLS < 0.1)
- [X] T097 Add the responsive checks at 375px, 768px and 1280px for the run panel, a comment box, both dialogs and `/drafts` to tests/e2e/responsive.spec.ts (no horizontal scroll except the code, the split layout falls back to unified below 768 px), and run `npm run test:visual:update` in the project's Podman image to create the baselines, reviewing each image
- [X] T098 Run `npm run check:bundle` and confirm `react-markdown`, `remark-gfm`, the AI modules and `@/server/*` are absent from the client bundle; run `npm run check:tokens`, `check:contrast` and `check:hairline` (no Hairline figure was added) and fix any finding
- [ ] T099 Live proof on the draft test repository only (constitution XV; I press every step; nothing here runs unprompted): follow quickstart.md section C against `luongnguyentrinh-kms/TestPR` (service session check of Copilot, a real review, one real submit with a suggestion, pending-review replacement, a large PR with Cancel; time the first finding of a small PR for SC-001), record each step dated in specs/007-ai-review-line-comments/evidence.md, and update the "Not proven" list in specs/005-copilot-cli-spike/decision-record.md **Not run, on purpose**: needs the user to press each step on `luongnguyentrinh-kms/TestPR` (constitution XV).
- [ ] T100 Run `npm run verify` (typecheck, lint, format, tokens, contrast, hairline, unit, ai, build, bundle, e2e, Lighthouse, sloplint) and `npm run test:integration`; fix every failure at its cause; record the sloplint REFLEX waivers, if any, with their reasons in this file **Open**: every part passes except `format:check` (about 79 files already failing on `main`), `tests/unit/repos-folder.test.ts` (one timeout, also fails on a clean stash), and three timing tests that pass alone but miss their limit under the full parallel run (`pr-states` 300 files, `inbox` SC-001).
- [ ] T101 Run the quickstart.md walk-through sections A, B and D end to end on the fixture stack and tick each row of its table; reread spec.md FR-001 to FR-041 and SC-001 to SC-011 against the finished feature and note any gap in the pull request description **Open**: covered by the automated equivalents (per-story e2e, axe, visual, Lighthouse); the manual walk-through and the FR/SC reread are not done.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks every story. Within it the migration tasks come first; the pure-code tasks marked [P] run beside them; the diff-rows conversion and the DraftProvider come last and need the earlier tasks of the phase.
- **US1 (Phase 3)**: after Foundational. No other story needed.
- **US2 (Phase 4)**: after US1 (needs comment boxes and the run to produce findings; the lifecycle part only needs Foundational).
- **US3 (Phase 5)**: after US2 (needs edit, delete and the store's validation).
- **US4 (Phase 6)**: after US3 (the replace step lives in the submit pipeline).
- **US5 (Phase 7)**: after US1 and US2; needs US3 only for the blocked list in the Submit dialog.
- **US6 (Phase 8)**: after US2 (shares the draft) and independent of US3 to US5.
- **US7 (Phase 9)** and **US8 (Phase 10)**: after US2; independent of each other.
- **Polish (Phase 11)**: after the stories you intend to ship; the live proof needs US1 to US4.

### Within Each Story

- Tests first, and see them fail; pure code before server code; server code before actions; actions before components; the page quality gates last.

### Parallel Opportunities

- Phase 2: the [P] pure-code and unit-test tasks in different files.
- US1: the two unit-test tasks, the matcher task and the batches/dedupe/rule-mapping/similar task are in different files and can run together; the prompt, the partition amendment and the `fetchReviewTarget` task are separate files.
- After US2: US5, US6, US7 and US8 can proceed in parallel by different people, provided the shared files named above are taken one at a time.

## Added 2027-01-03: step through the AI comments (FR-037)

- [X] Add commentSteps.ts (shared by j, k and the buttons) and AiCommentNav.tsx in the tab row of PrFrame; cover them in tests/e2e/pr-review-keyboard.spec.ts; regenerate the visual baselines

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1, then Phase 2 (stop and run the guard suites after the diff-rows conversion).
2. Phase 3 (US1). **Stop and validate** with quickstart steps 1 to 3, then the live proof of the review part only (no submit exists yet, so it writes nothing to GitHub).
3. Phases 4 and 5 (US2, US3) make the review usable end to end; validate quickstart steps 4 to 6 and 9, then run the live submit proof on the draft test repository.

### Incremental Delivery

1. US4 (pending review), US5 (re-review and stale), US6 (self-review), each validated with its quickstart rows.
2. US7 and US8, then Phase 11.
3. Each story adds value without breaking the earlier ones; the Foundational conversion of the diff rows is the one change that touches existing behaviour, and its guard suites run again at the end of every phase.

## Notes

- [P] tasks = different files, no dependencies on incomplete tasks.
- The [Story] label maps a task to its user story for traceability; Foundational, Setup and Polish tasks have none.
- Commit after each task or logical group; run the guard suites of the diff (`pr-files`, `pr-hostile`, `pr-panel`, `keyboard`, `inp`) after any change to DiffRows.
- Never push, comment, review, reply or resolve anywhere except the draft test repository, and then only when I explicitly ask (constitution XV).
