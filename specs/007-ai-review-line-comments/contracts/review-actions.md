# Contract: server actions and route handlers of the review flow

Style follows `src/app/pr/actions.ts`: `"use server"`, one exported async function per action, input is
`unknown` and parsed with Zod, output is `{ ok: true, … } | { ok: false, code, message }`, never throws to
the client, writes only the local database unless stated, logs with `logSafe`. File:
`src/app/pr/review-actions.ts`; types and Zod in `src/lib/review/actions.ts`. `nodeId` is always checked
against the stored draft or the live PR; a client-supplied `owner/repo/number` is never trusted for a write.

Common failure codes: `invalid_input`, `unavailable` (database), `not_found`, `conflict` (version
mismatch, the client re-reads), `pr_ended`, `read_only` (a `closed_readonly` or `submitted` draft),
`head_moved` (the live head is not the one the client sent).

`pr_ended`: every action that reads the live PR (`getRunPanel`, `startReviewRun`, `retryFailedBatches`,
`addComment`, `reanchorComment`, `prepareSubmit`, `submitReview`) answers `pr_ended` when GitHub says the
PR is merged or closed, after calling `closeDraft` (research R11), so Run and Submit are disabled and the
draft becomes read-only without a page reload.

## Run

| Action | Input | Result / effect |
|--------|-------|-----------------|
| `getRunPanel(ref)` | PR address | The preflight (R1) and panel data: `{ preflight: { ok } \| { ok:false, missing: "copilot"\|"reposFolder"\|"model"\|"signedIn", link }, models: ModelInfo[], defaultModel, ruleSets: {id,name,ticked}[], noRules, sinceLast: { available, lastOid, reason? }, runningRunId }`. Reads local data, the Copilot status and `fetchReviewContext`. |
| `startReviewRun` | `{ nodeId, mode, model, ruleSetIds[], instruction?, range: "whole"\|"since_last", files?: string[], restart?: boolean }` | Re-checks preflight, refuses a second run (`run_in_progress`), refuses `mode` that disagrees with the PR author, writes the `review_runs` row, starts the job, returns `{ runId }`. `restart` applies R19 before the first batch. |
| `cancelReviewRun` | `{ runId }` | Cancels the handle, waits for it, returns the final status. Findings of finished batches stay. |
| `retryFailedBatches` | `{ runId, model? }` | Only for a `done` run with a non-empty `failed_batches`. Starts a **new** run row (`retry_of = runId`) with `file_scope` = the files of the failed batches and the same range, rules and instruction; same preflight and one-run-per-PR rules. |
| `GET /api/review/runs/[id]` | – | `RunStatusView`. Loopback-only like the other routes (`src/proxy.ts`). |

## Draft

All take `expectedVersion` of the row they change; a mismatch is `conflict`.

| Action | Input | Notes |
|--------|-------|-------|
| `addComment` | `{ nodeId, headOid, path, side, line, startLine?, body, suggestion? }` | `headOid` is the head of the diff the user is looking at. The server reads the PR **live** (`fetchReviewTarget` + `fetchPrFiles`; no cache is used, so it works for a PR that is not in the inbox); a live head different from `headOid` is `head_moved` (the client reloads the diff). Then validates `path` and the lines with `anchorsFromFiles` + `isAnchored`, sets `anchored_oid = headOid`, creates the draft on first use (replacing a `submitted` one); `source = mine`. Refused for `mode = self`. |
| `editComment` | `{ id, body, suggestion?, expectedVersion }` | Sets `edited` when different from the original; limits per R18; `suggestion` only on RIGHT. |
| `deleteComment` | `{ id, reason?: DeleteReason, expectedVersion }` | `state = deleted`; writes a `finding_outcomes` row for an AI comment. Also the self-review dismiss. |
| `restoreComment` | `{ id, expectedVersion }` | Back to `active` with edits; removes the outcome row. |
| `reanchorComment` | `{ id, headOid, path, side, line, startLine?, expectedVersion }` | Same live validation and `head_moved` rule as `addComment`; updates `anchored_oid` to `headOid`. |
| `setDraftFields` | `{ nodeId, verdict?, summary?, expectedVersion }` | Autosave of the confirm step's inputs. |
| `discardDraft` | `{ nodeId }` | Deletes the draft (any state but `sending`); writes `left_unposted` outcomes. Used by Discard on a closed draft and by "Start over". |

## Submit (the only writes to GitHub)

| Action | Input | Result |
|--------|-------|--------|
| `prepareSubmit` | `{ nodeId }` | Live reads only. Returns `SubmitPreview` (data-model.md). Refuses `mode = self` (`not_submittable`) and `submit_state <> idle` (`submit_pending`, with a reconcile started). |
| `submitReview` | `{ nodeId, headOid, verdict, summary, expectedVersion }` | The pipeline in `github-review-operations.md`. Results: `{ ok: true, url }`; `{ ok: false, code: "head_moved", preview }`; `{ ok: false, code: "blocked", blocked[] }`; or a GitHub code (`rate_limited` + `retryAt`, `access_denied`, `review_rejected`, `token_rejected`, `sso_required`, `outcome_unknown`). Not callable twice at once: a process-local set per `nodeId` and the `submit_state` row guard it. |
| `reconcileSubmit` | `{ nodeId }` | Runs R8; returns the new `submit_state` and, if found, the review link. Called by the page when `submit_state <> idle`. |

## Save as rule

`prefillRule({ commentId })` returns `{ title, rationale, severity | null, sets: {id,name}[] }` (limits of
006 applied). The write is 006's `saveRule` / `createRuleSet`, unchanged; nothing in the draft changes.

## Lifecycle (server-internal, not actions)

`closeDraft(nodeId, now)`, `reconcileDrafts()`, `purgeClosedDrafts(now)` in `src/server/review/lifecycle.ts`
(R11), called from `loadPrPage`, the fetch run and start-up. `listClosedDrafts()` feeds `/drafts`;
`discardDraft` is the page's Discard.

## Untrusted input

Every string that comes from the browser is length-limited and stripped of control characters (`stripControl`)
before it is stored; every string that comes from Copilot or GitHub is the same, and is shown as plain text.
