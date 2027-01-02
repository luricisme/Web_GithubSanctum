# Research: AI Review → Line Comments

Decisions that the plan rests on. Each has the decision, why, and what was rejected. Items marked
**open in 005** come from "Not proven" in `specs/005-copilot-cli-spike/decision-record.md`.

## R1. Prove the integration works from the app's own server first (open in 005)

**Decision.** The run panel's server side runs a *preflight* before it enables the button:
`checkCopilot()`, the repos-folder check, `loadModelSettings()` and `loadRuleSetViews()`. It runs inside
the Next.js server process, so a missing `PATH`, a missing Copilot sign-in or a different credential
store under the Windows sign-in service shows up as an ordinary "Copilot CLI unavailable" message with a
link to Setup → Connections. The first tasks also run `quickstart.md` section C once from the app
started by `npm run service:install` (the background start), against the draft test repository.

**Why.** 005 proved Copilot from a terminal script only. The preflight costs no AI run and turns the
unproven case into a visible state instead of a failed run.

**Rejected.** A separate "diagnostics" page (more UI for the same signal); assuming the terminal result
holds (the 005 record says not proven).

## R2. A run is a background job in the server process, polled by the browser

**Decision.** `startReviewRun` (server action) validates input, writes a `review_runs` row with status
`running`, starts the work without awaiting it, and returns the run id. The work lives in
`src/server/review/run.ts` and keeps a handle in a process-local map (`activeRuns`) so it can be
cancelled. The browser polls `GET /api/review/runs/[id]` every 1.5 s for `{status, stage, batch,
batches, dropped, failure}` and calls `router.refresh()` once when the status turns terminal. A `running`
row with no handle in the map (the server restarted mid-run) is reported as `failed: interrupted` on the
next poll and in the next preflight.

**Why.** A review takes seconds to minutes; a server action that waits that long ties up the request and
loses progress on a reload. Polling is simpler than a stream and survives a page reload (the panel
re-attaches to the running row by PR). One run per PR is already enforced by 005's lock file; the row
adds the user-facing state.

**Rejected.** Server-Sent Events or a streaming route (more moving parts for a status that changes every
few seconds); running inside the server action (blocks, no cancel).

## R3. The review prompt: a file with numbered diff lines, batched by file

**Decision.** `src/lib/ai/review-prompt.ts` (pure) builds, per batch, one prompt file with: a fixed
instruction block; the PR title and description inside a clearly marked *untrusted data* section; the
rules that apply to the batch's files; the optional user instruction (also in the data section); and for
each file in the batch its diff with **explicit old and new line numbers on every line** and the words
"comment only on lines marked CHANGED or CONTEXT, with RIGHT = new number and LEFT = old number". The
005 live finding (the model commented on an unchanged line) is the reason for the numbers.

Batching (`src/lib/review/batches.ts`, pure): files are taken in PR order and added to a batch while the
batch's diff stays under `BATCH_DIFF_CHARS` (500,000 characters, about 125,000 tokens; a PR under that is reviewed in one run, see D22). A file whose own diff exceeds the budget
is its own batch with its diff cut at the budget and marked "truncated"; the result says how many files
were reviewed only in part. At most `MAX_BATCHES` (40) batches run; a PR beyond that asks the user to
limit the review to selected files. Rules are filtered per batch by file scope (R13); a rule text is cut
at 6 KB and a rule set contributes at most 100 rules (the 006 limits).

**Why.** Prompts travel in a file (005 finding 9), so size is the only limit. Numbering the lines removes
the model's counting; batching bounds each run to the 5 to 12 s the spike measured and gives the
progress and partial-result behaviour the spec asks for (FR-008).

**Rejected.** One prompt for the whole PR (fails on large PRs, and one bad batch loses all); letting the
model read the diff itself with its tools (it would count lines unaided, which is what failed in 005).

## R4. Drop bad findings one by one; fail only on a structurally bad answer (amends 005)

**Decision.** `reviewOutputSchema` stays strict for *structure* (unknown keys, wrong types, bad severity,
`startLine > line`, `suggestion` on `LEFT`): any such error still rejects the whole answer as
`invalid_output`. Anchoring changes: `checkReviewAnchors` is replaced by `partitionReviewAnchors(output,
anchors) → { kept: Finding[]; dropped: { path; line; side; reason }[] }`, where reason is `path_unsafe`,
`path_not_in_pr` or `line_not_in_diff`. The worktree path check (`resolveInsideWorktree`) also drops, not
rejects. `validateAnswer("review", …)` returns `{ findings, summary, dropped }`. If `kept` is empty and
`dropped` is not, the run result is `nothing_usable` (not saved, reason shown). Dropped entries are
stored on the run row (path, line, side, reason; never the model's text). 005's `decision-record.md`
gets an "Amendment (feature 007)" section and its tests (`tests/ai/answer.test.ts`,
`tests/ai/output-schema.test.ts`, `tests/ai/hostile-input.test.ts`) are updated.

**Why.** The clarification of 2026-12-14. A finding that fails the check is still never shown.

**Rejected.** A retry with a correction prompt (extra AI run per bad finding, not asked for).

## R5. Anchoring at submit uses the diff GitHub shows, not the local git diff

**Decision.** At submit the server fetches the PR's changed files fresh (`fetchPrFiles`, the same REST
`pulls/{n}/files` that feature 004 reads, with patches) and builds anchors with a new pure
`anchorsFromFiles(files)` in `src/lib/ai/anchor.ts` that reuses `parsePatch`. `isAnchored` (already
written for exactly this, per its own comment) validates every comment. The review run keeps using
`computeAnchors` (git three-dot diff in the worktree) because it must not depend on a network call per
batch, and both agree because GitHub's `files` patches are the same three-dot diff.

A file whose patch GitHub did not return (too large, binary) has no anchors, so a comment on it is
`not_anchored` and cannot be submitted (it can be dropped).

**Why.** The comment position GitHub accepts is defined by *its* diff at the moment of the request, and
the constitution (XIV) asks for validation against the PR diff before sending.

**Rejected.** Validating against the local worktree at submit (the worktree may be at an older head).

## R6. "Only changes since my last review"

**Decision.** `fetchReviewContext` (GitHub module, read) lists my reviews (`GET …/pulls/{n}/reviews`,
paged to 5 pages), takes my newest non-pending one and its `commit_id`, then checks the range with
`GET …/compare/{commit_id}...{headOid}`: usable when `status` is `ahead` or `identical`. Anything else
(404, `diverged`, `behind`) means the commit is gone (force-push) and only the whole PR is offered. In
the run, a since-last review computes `git diff <lastOid> <headOid>` in the worktree and keeps a finding
only if it is a **RIGHT** line added or changed in that range **and** anchored in the PR diff. LEFT-side
findings are not produced in this mode (a line removed since my last review has no stable old line
number against the PR base).

**Why.** Compare is one cheap read and decides availability without waiting for a worktree. The RIGHT-only
rule keeps every comment anchorable and is the case people mean by "what changed since I looked".

**Rejected.** Mapping old lines through both diffs (fragile, error-prone); using the review's
`submitted_at` to pick commits (clock-based, wrong after rebases).

## R7. GitHub writes: two REST calls, one review request

**Decision.** The GitHub module gains three write operations and keeps one entry point (XIV):
`createReview` (`POST /repos/{o}/{r}/pulls/{n}/reviews` with `commit_id`, `event`, `body`, `comments[]` of
`{path, body, line, side, start_line?, start_side?}`), `deletePendingReview`
(`DELETE …/reviews/{review_id}`), and the reads `fetchPendingReview`, `fetchReviewContext`,
`fetchPrFiles`, `fetchReviewTarget`, `findSubmittedReview` (all REST `GET`). Event values are `COMMENT`,
`APPROVE`, `REQUEST_CHANGES`. `commit_id` is the head the comments were validated against, so GitHub
anchors them to that commit and rejects a head that moved with `422` rather than misplacing them.
New error codes: `review_rejected` (422), `access_denied` (403 that is neither a rate limit nor SSO) and
`outcome_unknown` (a write that did not complete: timeout, reset). Errors carry only the code (existing
rule: nothing from GitHub is kept).

`tests/contract/github/read-only.test.ts` keeps proving the *detail* operation is read-only and gains a
sibling that allows exactly the two write routes; `tests/unit/github/exports.test.ts` lists the new
names; the module README states the change and why (this spec).

**Why.** REST creates a review with all its comments in one request (spec FR-028); a GraphQL mutation
would need a pending review plus a submit, i.e. two writes and a window where a pending review exists.

**Rejected.** GraphQL `addPullRequestReview` + `submitPullRequestReview` (two requests; leaves a pending
review if the second fails); submitting the existing pending review with an event (cannot carry my edits).

## R8. An unknown submit outcome is reconciled before another submit

**Decision.** `review_drafts.submit_state` is `idle`, `sending` or `unknown`, with `submit_started_at`,
`submit_head_oid`, `submit_comment_count`. Before sending, the action sets `sending`. Success sets
`idle` + `submitted`. A `review_rejected`, `access_denied`, `rate_limited` or other *definite* failure sets
`idle`. `outcome_unknown` leaves `unknown`. While the state is not `idle`, Submit is disabled and the page
runs `reconcileSubmit`: `findSubmittedReview` looks for a review of mine with `submitted_at` ≥
`submit_started_at - 60 s`, the same `commit_id` and the same comment count. Found → treat as accepted
(link it, record it in the activity log, mark submitted). Not found after the retry window → `idle`, so
submitting again is safe. A `sending` row older than 5 minutes (server restarted) is treated as `unknown`.

**Why.** GitHub has no idempotency key; this is the only way to meet FR-030.

## R9. Draft boxes render in the client, with plain text; thread boxes stay on the server

**Decision.** The diff rows move into a client component `DiffRows` (unified and split layouts, same
markup and classes as today). The server `DiffTable` parses the patch, renders each existing thread with
the existing server `ThreadBox` (Markdown stays on the server) and passes them to `DiffRows` as ready
React nodes keyed by anchor key. `DiffRows` reads the draft from a `DraftProvider` context and renders
draft comment boxes under their lines, a **+** button in each line's number cell (a real `<button>`,
reachable by keyboard) and the composer. A comment body is shown as plain text with line breaks and its
suggestion as the existing `SuggestionBlock` (a pure component, safe in the client).

**Why.** Adding, editing, deleting and restoring must not wait for a server render: `loadPrPage` reads
GitHub, so a `router.refresh()` per edit would be slow and would re-fetch the PR. A client body also
makes keyboard navigation between boxes a plain DOM concern. Markdown stays out of the browser
(`check:bundle` enforces it), so the preview guarantees the exact posted text, not GitHub's rendering;
the spec wording was adjusted to say so.

**Risk.** INP on a large diff. Mitigation: the existing closed-by-default rules (`CLOSED_ABOVE_CHANGED`,
`CLOSED_AFTER_RENDERED`) stay, the draft context splits by file so one edit re-renders one file, and
`tests/e2e/inp.spec.ts` gets a 1,500-line case.

**Rejected.** Draft rows rendered by the server after each action (slow, re-fetches GitHub); a portal into
server-rendered slot rows (doubles the rows); a client Markdown renderer (breaks the bundle rule).

## R10. A pending review on GitHub is synced into the draft, never silently overwritten

**Decision.** On opening a PR that I did not author, the page loads `fetchPendingReview` (my review in
state `PENDING` and its comments) next to the PR. New comments (by GitHub comment node id) are inserted
into the draft as `source = github_pending`. A comment already imported keeps my local text; if GitHub's
text differs, the comment is flagged `changed_on_github`. A comment that is no longer on GitHub is flagged
`missing_on_github`. At Submit, `prepareSubmit` fetches it again and shows differences; the submit then
deletes whatever pending review exists and posts the draft. The pending review's own summary text is
offered as the initial summary when the summary is empty.

**Why.** Spec US4 and the edge case about changes on github.com while editing.

## R11. Draft lifecycle on a closed PR, and what survives

**Decision.** Three hooks:
1. `loadPrPage` (`src/server/pr/load.ts`, the `ended` branch): before `deleteForRef`, call
   `closeDraft(nodeId, now)`: with unsent active comments the draft becomes `closed_readonly` with
   `closed_at = now`; without any it is deleted.
2. The daily fetch (`fetch-run`) calls `reconcileDrafts()` after it stores the lists: for each open draft
   whose PR node id is not in the fetched lists and has unsent comments, ask GitHub for the state of those
   nodes in one read-only `nodes(ids:)` query; `MERGED`/`CLOSED` → `closeDraft`. (A PR can leave the lists
   while open, for example a hidden repository, so absence alone proves nothing.)
3. `purgeClosedDrafts(now)` runs at start-up and after each fetch: delete `closed_readonly` drafts whose
   `closed_at` is more than 30 days old.

`finding_outcomes` rows (no comment text) outlive the draft so feature 009's stats and the success
metrics keep working. Drafts are **not** keyed to `pull_requests`, whose `replaceInbox` deletes by
membership (`src/server/inbox/store.ts`), so they never disappear because a repository was hidden.

**Why.** The 2026-12-14 clarification, within D18's rule that closed PRs are not tracked.

## R12. One local activity table, written now, read by 009

**Decision.** `activity_entries` (`id`, `at`, `kind`, `owner`, `repo`, `number`, `what`, `where_text`,
`source`, `detail jsonb`, `result`) is created in migration 0004. Feature 007 writes
`review_submitted`, `pending_review_deleted`, `worktree_prepared` and `clone` with the audit fields of the
005 decision record; feature 009 adds the page and the filters.

**Why.** Constitution XI makes the log a condition of every write; no table exists yet, and two features
inventing one each would collide.

## R13. Rule file scopes need a small matcher

**Decision.** `src/lib/rules/match.ts` (pure) implements `*`, `**`, `?` and plain segments over
forward-slash paths, case-sensitive, for the safe patterns that `normalisePattern` (006) already
validates. An empty scope matches every file. 006 explicitly leaves matching to this feature.

**Rejected.** Adding `micromatch` (a dependency for about 40 lines the validator already constrains);
Node's `path.matchesGlob` (experimental on Node 22).

## R14. Keyboard shortcuts

**Decision.** `src/lib/review/keymap.ts` (pure): `j` next comment, `k` previous, `e` edit, `d` delete,
`u` restore the last deleted, `?` list. One `keydown` listener on the Files view, ignored while focus is
in `input`, `textarea`, `select`, a `contenteditable` or a dialog, and ignored with Ctrl, Alt or Meta.
Movement focuses the comment box (`tabindex="-1"`, visible `:focus-visible` ring) and scrolls it into view,
opening the `<details>` around it as `PrFrame` already does. "Approve" is not mapped (008).

## R15. Save as rule reuses the Setup form

**Decision.** A shadcn `dialog` (added with the shadcn CLI; the 21st MCP is searched first when it is
signed in) hosts the 006 `RuleForm` with prefilled values, plus a `<Select>` for the rule set and a
"New rule set" choice. The 006 actions `saveRule` and `createRuleSet` do the write; nothing about them
changes. Title = first line of the comment cut to the title limit, rationale = the comment text without a
suggestion block, severity = the finding's (none for my own comment, which must be chosen).

## R16. The summary is drafted without AI

**Decision.** `src/lib/review/summary.ts`: "N comments on M files: 2 major, 1 minor." followed by one line
per file (path and count) when there are five files or fewer. No signature or footer (D13). It is a
proposal in an editable box.

**Why.** Spec assumption; an extra AI run per submit is cost and risk for little gain.

## R17. Defaults that no feature owns yet

**Decision.** Verdict default `COMMENT`; AI drafts in English unless the instruction says otherwise. A
constant `DEFAULT_VERDICT` in `src/lib/review/limits.ts` is the one place to change when the Defaults
section of Setup gets a feature. `docs/product.md` records the gap (spec FR-041).

## R18. Limits (shown in the UI)

| Limit | Value | Where |
|-------|-------|-------|
| Instruction | 1,000 characters | run panel |
| Comment text (with its suggestion block) | 60,000 characters (GitHub allows 65,536) | edit and add |
| Review summary | 20,000 characters | confirm step |
| Files in a "limit to these files" selection | 500 | run panel |
| Batch diff budget / batches per run | 500,000 characters / 40 | review prompt |
| AI findings kept per run | 500 (the schema's existing cap) | answer validation |
| Poll interval | 1.5 s | run panel |
| Closed draft retention | 30 days from first seen closed | lifecycle |

## R19. Re-run, duplicates and "similar thread"

**Decision.** *Keep earlier findings* adds new ones; *Start the AI part over* removes the `ai`
comments of earlier runs outright, including the deleted ones (the user asked for a fresh start, so nothing
old is listed or holds a new finding back; an unposted one without an outcome is recorded as `replaced`), and
keeps `mine`, `github_pending` and edited ones that were not deleted. With *Keep earlier findings*, the prompt also lists the draft's comments on the batch's files, deleted ones with their reason, inside the untrusted-data block, and tells the model not to report them again (at most 150 lines of 400 characters). A new finding is still skipped when an existing
or deleted comment has the same `(path, side, line, rule)`. "Similar thread exists" compares the
finding's path and line range with open threads of other reviewers (`src/lib/review/similar.ts`, pure,
overlap on the same side), and stores the thread id.

## R20. Self-review shares the draft tables

**Decision.** `review_drafts.mode` is `review` or `self`. A `self` draft has no verdict, no summary and no
submit path: `prepareSubmit` and `submitReview` refuse it with `not_submittable` and no component for
Submit is rendered on a PR I authored. Dismiss is the same operation as delete (same reasons, same
restore). The mode is fixed by the PR author at creation.

## R22. Adding or re-anchoring a comment validates against the live diff

**Decision.** `addComment` and `reanchorComment` carry the `headOid` of the diff the user is looking at and
validate against a fresh `fetchPrFiles` (and `fetchReviewTarget` for the head), never against the stored
copy of the PR, which does not exist for a PR outside the inbox and may be older than the page. A moved
head is `head_moved`; the client reloads the diff and the user clicks again.

**Why.** The position GitHub accepts is the one in the diff it serves now (R5); one extra read per added
comment is cheap next to a comment on the wrong line (spec SC-004).

**Rejected.** The `pr_detail_cache` copy (missing for untracked PRs, possibly stale).

## R23. A failed batch can be retried alone

**Decision.** A failed batch is stored in `review_runs.failed_batches`; `retryFailedBatches` starts a new
run row (`retry_of`) over only those files, so each attempt keeps its own audit row and the original run
stays as it ended. Spec FR-008.

## R21. New UI primitives

Only shadcn/ui and Tailwind: `dialog` is added (shadcn CLI). The 21st MCP is not used: it needs a browser sign-in this session cannot do; the skip is recorded here, as in features 004 and 006. `Select`, `Checkbox`, `Textarea`, `Button`,
`Badge`, `Tabs`, `Input`, `Label` already exist. No dependency is added to `package.json`.
