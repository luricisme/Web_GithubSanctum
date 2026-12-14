# Quickstart: validating AI Review → Line Comments

How to prove the feature works. Contracts: [github-review-operations.md](./contracts/github-review-operations.md),
[review-actions.md](./contracts/review-actions.md), [review-run.md](./contracts/review-run.md). Tables:
[data-model.md](./data-model.md).

## Prerequisites

- Node 22 (`.nvmrc`), `npm ci`, Podman running, `npm run db:up`, `npm run db:migrate` (applies 0004).
- Nothing else is needed for sections A and B: they use fixtures, a fake Copilot CLI and a fixture GitHub
  server. **Constitution XV: no live GitHub in A or B, and section C uses only the draft test repository in
  `docs/test-repository.md`, on my explicit action.**

## A. Offline checks (no network, no AI)

```text
npm run typecheck && npm run lint && npm run format:check
npm run check:tokens && npm run check:contrast && npm run check:hairline
npm run test:unit          # pure code: prompt, batches, anchors, summary, keymap, matcher, schemas
npm run test:ai            # review run with the fake Copilot, amended answer validation, hostile input
npm run test:integration   # draft store, concurrency, lifecycle, outcomes, activity, migration 0004
npm run check:bundle       # react-markdown and the AI modules are still absent from the client bundle
```

Expected: all green; `tests/contract/github/` proves one `POST …/reviews` per submit and only the two
write routes; `tests/integration/token-leak.test.ts` finds no token-shaped string in any new table.

## B. End to end on the fixture stack

```text
npm run test:e2e           # includes pr-review-run, pr-review-draft, pr-review-submit, pr-review-pending,
                           #   pr-review-rereview, pr-self-review, pr-save-as-rule, pr-review-keyboard,
                           #   drafts-closed, a11y, responsive, inp
npm run test:visual        # the new states at 375 / 768 / 1280 px
```

To look at it by hand: `npm run stack:fixture`, open the printed URL, then the PR waiting for my review.

| Step | Do | Expect |
|------|----|--------|
| 1 | Open a PR I did not author | The run panel shows the Review default model and the pre-ticked rule sets of the Effective rules preview; no resolve control |
| 2 | **Review with AI** | Stages, a progress count, Cancel; then comment boxes under their lines with severity, rule, explanation, text, suggested change; the side panel lists them; a notice names any dropped findings |
| 3 | Reload the page | The draft is still there |
| 4 | Edit one, delete one with "duplicate", click **+** on a line and add my own | Three visually distinct sources; the deleted one is in the deleted list; restore brings it back with its edit |
| 5 | **Submit review** | The confirm step lists exact texts, verdict (default Comment), summary box with **Draft a summary**; the fixture server's log is still empty of writes |
| 6 | Confirm | The log shows exactly one `POST …/reviews` with the previewed comments, one activity entry, a link to the review |
| 7 | Make the fixture's head move, reopen the PR | Findings marked possibly out of date; a comment on a vanished line is "not anchored" and blocks submit until re-anchored or dropped |
| 8 | Fixture with a pending review | Its comments appear marked "from GitHub pending review"; the confirm step says it will be replaced; the log shows `DELETE` then `POST` |
| 9 | Fixture where the review `POST` fails (422, then a reset) | Draft intact; after the reset the page reconciles before it allows another submit |
| 10 | A PR I authored | **Self-review** only; findings marked "only for me"; no Submit anywhere |
| 11 | **Save as rule** on a finding | The rule form opens prefilled; saving adds a rule in Setup → Rule sets; the draft is unchanged |
| 12 | Press `?` | The shortcut list; `j`/`k`/`e`/`d`/`u` work; typing in a box types text |
| 13 | Mark a PR with unsent comments as merged in the fixture, open the inbox | **Drafts of closed PRs** lists it read-only; Discard removes it |

## C. Live proof on the draft test repository (my explicit action only)

Purpose: close the "not proven" items of the 005 record that this feature depends on. Uses
`luongnguyentrinh-kms/TestPR` and nothing else (`docs/test-repository.md`).

1. Install the background start (`npm run service:install`), sign out and in to Windows, open the app.
   Setup → Connections must show Copilot CLI installed and signed in **from the service session** (R1).
2. On a TestPR PR from the second account, press Review with AI with a ticked model. Expect findings on
   changed lines, a recorded CLI path and version on the run row, no change in my checkout.
3. Submit a review with one comment, one suggestion and verdict Comment. Check on github.com that it is one
   review with the comment on the right line and the suggestion as "Suggested change", with no footer.
4. Start a pending review on github.com, reopen the PR in the app, submit, and check that the pending
   review was replaced by one review.
5. Review the TestPR branch with the large change to see batches and Cancel.
6. Record the outcome of each step in `specs/007-ai-review-line-comments/evidence.md` (one dated
   paragraph per step, no real data beyond the test repository), and update the 005 record's "Not
   proven" list for what is now proven.

## D. Quality gates before merge

`npm run verify` (typecheck, lint, format, tokens, contrast, hairline, unit, ai, build, bundle, e2e,
Lighthouse, sloplint). The sloplint gate (`npm run sloplint`) covers the PR page and `/drafts` with zero
FAIL; every REFLEX fixed or waived with a reason in `plan.md`. Accessibility: axe on the PR page with a
draft, the confirm dialog and the Save as rule dialog; keyboard-only pass of step 12.
