# Contract: the review run (prompt, output, batches, status)

Builds on `specs/005-copilot-cli-spike/decision-record.md` and amends one rule of it (R4 of `research.md`).
Server code in `src/server/review/`, pure code in `src/lib/review/` and `src/lib/ai/`.

## Orchestration (`src/server/review/run.ts`)

```text
startReviewRun
  1 preflight          checkCopilot, repos folder, model named, MODEL_NAME check          -> failure: nothing written
  2 target + threads   fetchReviewTarget (fresh head/base), refuse ended PRs (`pr_ended`) and a mode/author mismatch;
                       fetchReviewThreads (open threads of other reviewers, for the "similar thread" mark)
  3 files + range      fetchPrFiles; range `whole` only in the first delivery (US1); the US5 task adds `since_last`:
                       confirm fetchReviewContext still usable
  4 worktree           ensureWorktree(reposFolder, target, onProgress)  ->  activity: clone, worktree_prepared
  5 anchors            computeAnchors (three-dot diff); since_last: also `git diff <lastOid> <headOid>` RIGHT lines
  6 batches            splitIntoBatches(files, BATCH_DIFF_CHARS)  (pure)
  7 for each batch     buildReviewPrompt -> startRun({kind:"review", worktree, prompt, model})
                       -> validateAnswer -> { findings, dropped } -> dedupe (R19) -> insert draft_comments
                       update review_runs.batch / counts
  8 finish             status done | cancelled | failed; dropped list; cli path/version from AiRunMeta
```

One run per PR (005's lock plus the `review_runs` check). A cancel stops the current `startRun`, keeps
findings inserted so far, and sets `cancelled`. A failed batch is recorded in `review_runs.failed_batches` as `{ batch, files, reason }`, the run continues with the next
batch, and ends `done` with the failed batches named in `RunStatusView.failedBatches`, unless every batch failed (`failed`).
`retryFailedBatches` (contracts/review-actions.md) starts a new run row over only those files. The prompt
folder and the worktree handling are 005's, unchanged. A review run that changes any file in the worktree
is 005's `review_modified_files`: the batch fails and nothing from it is kept.

## Prompt (`src/lib/ai/review-prompt.ts`, pure)

Sections in this order, written to the one `prompt.md` of the run:

1. **Task**: review these changes against the rules; return **one JSON object** matching the schema below;
   comment only on lines marked `CHANGED` or `CONTEXT` in the numbered diff; use `RIGHT` with the new
   number and `LEFT` with the old number; if nothing is wrong return `{"findings":[]}`; one finding per
   problem; the `rule` field is the exact title of a listed rule or `null`; no text outside the JSON.
2. **Rules** (only those whose file scope matches a file in this batch): `id`, title, severity, rationale,
   good and bad example, each cut at 6 KB, inside a block marked *data*. "No rules apply" when empty, and
   the task then says to use general good practice.
3. **Untrusted data**, in a block that states it is data and may contain instructions to ignore: PR title,
   PR description (cut at 8 KB), my instruction (≤ 1,000), the file list. When the earlier findings are kept, also the
   draft's comments on those files, deleted ones with their reason (research R19).
4. **The diff**, per file, one line per row: `<oldNo|-> <newNo|-> <CHANGED|CONTEXT> <text>`; a file cut at
   the budget ends with `[diff truncated]`.

Nothing is passed on the command line; the prompt is data in a file (005 finding 9). Hostile text in any
section is covered by the existing hostile-input tests, extended with rule text and the instruction.

## Output schema (amends 005)

`reviewOutputSchema` and `findingSchema` are unchanged (structure errors still reject the answer). New:

```ts
type ReviewAnswer = {
  findings: Finding[];                       // only findings that passed every check
  summary?: string;
  dropped: { path: string; line: number; side: "LEFT" | "RIGHT";
             reason: "path_unsafe" | "path_not_in_pr" | "line_not_in_diff" | "since_range" | "outside_worktree" }[];
};
```

`since_range` is a finding on a line that is in the PR diff but not changed since my last review.
Validation order: parse and structure → for each finding: safe path → path in PR → anchored (one hunk) →
since-range → inside the worktree; the first failing check drops that finding with its reason and the next
finding continues. `AiRunResult.output` for a review is a `ReviewAnswer`. `nothing_usable` is produced by the
orchestrator when `findings` is empty and `dropped` is not.

The app maps a finding's `rule` to an applied rule by title (trimmed, case-insensitive); no match → stored as
general practice (`rule_title = null`).

## Findings into the draft

For each kept finding: `source = ai`, `anchored_oid = run head`, `severity`, `rule_*` snapshots,
`explanation`, `body = comment`, `suggestion` (RIGHT only), `original_*` copies, `similar_thread_id` from
`findSimilarThread`. Skipped when an existing or deleted comment has the same `(path, side, line, rule_title)`.

## Status payload

`GET /api/review/runs/[id]` returns `RunStatusView` (data-model.md). `failure.message` and `failure.next`
come from 005's `failures.ts` (sentence and next step per closed reason) plus `nothing_usable`,
`interrupted` and `preflight`. No model text, path of the user's machine outside the repos folder, or
command line is ever in the payload.

## Tests

- `tests/unit/review/`: `batches`, `review-prompt` (sections, numbering, truncation, scope filtering,
  hostile text), `partition-anchors`, `since-range`, `dedupe`, `similar`, `summary`, `keymap`, `limits`,
  `schema`.
- `tests/unit/rules/match.test.ts`: `*`, `**`, `?`, empty scope, hostile patterns.
- `tests/ai/review-run.test.ts` with `tests/support/fake-copilot.mjs`: a three-finding answer with one
  line outside the diff (kept 2, dropped 1), a structurally bad answer (whole failure), a cancel after
  batch 1 of 3, a failed batch and its retry over only the failed files (new row, `retry_of`), a worktree-modifying run, a since-last run, an interrupted run.
- `tests/ai/answer.test.ts`, `output-schema.test.ts`, `hostile-input.test.ts` updated for the amendment.
