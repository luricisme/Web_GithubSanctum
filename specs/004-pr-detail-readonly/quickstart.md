# Quickstart: Validating PR Detail (Read-Only)

A run-through that proves the feature end to end. Part A needs no GitHub account (this is what CI
runs). Part B uses your own token. Assumes Features 001 to 003 are merged, Node 22 (`.nvmrc`),
Podman, and `npm ci` done. Addresses use the fixture PRs F1 to F6 in
[contracts/ci-checks.md](./contracts/ci-checks.md).

## A. Everything offline, on the fixture stack

### A1. Static and unit checks

```text
npm run typecheck && npm run lint && npm run format:check
npm run check:tokens && npm run check:contrast && npm run check:hairline
npm run test:unit
```

Expect: all pass. The unit run includes the GitHub contract tests (timeline kinds, threads in every
state, paging and caps, file kinds, ended PRs, every error code, activity lists), the diff parser,
thread anchoring, panel filters, the new-item rule, the Markdown safety samples and the module
surface list.

### A2. Database tests

```text
npm run db:up
npm run db:migrate
npm run test:integration
```

Expect: four new tables and two new columns; a second migrate changes nothing; the loader returns
the right result for every row of its table; `recordOpen` handles first, same-visit, new-visit and
refused cases; viewed marks are cleared when a file's sha changes; the cleanup runs only on a
`success` fetch and is atomic; a merged PR is purged at once.

### A3. Run the app on the fixture stack

```text
npm run build
npm run stack:fixture        # http://127.0.0.1:3000 (fixture GitHub on :4010)
```

| Address / action | Expect (spec) |
|------------------|---------------|
| `/`, row for #482 → **Open in app** | The PR opens in the app; the "not available yet" notice is gone; header shows title, number, repository, `head` into `base`, CI, review, "Open on GitHub" (US1-1, 1-2) |
| `/pr/lumen-works/billing-api/482` Conversation | Description, comments, reviews with verdicts, commits in time order; formatted text; suggestion shown as "Suggested change" without an apply control (US1-3..6) |
| **Files changed** | File list with counts and totals; unified diff; threads under their lines with Unresolved, Resolved, Outdated labels; resolved ones collapsed; the outdated one at its file with its code (US2-1, 2-4..6) |
| Switch **Split**, reload | Split layout remembered; at 375 px it falls back to unified with a note (US2-2) |
| Mark a file **Viewed** | Counter "1 viewed"; mark persists after reload; no request to GitHub in the fixture log (US2-3) |
| `/pr/lumen-works/web-app/1207` Files changed | A fork PR that reads like any other; renamed, binary/empty and too-large files each explained; a thread on a file not in the diff in its own group; switching tabs and back keeps each view's scroll position (US1-7, US2-7, FR-003) |
| Panel: **Unresolved** / **All** | Default Unresolved on #482 and All on #1207; entries jump to the thread (tab switch, `<details>` opened, focus moved); the unresolved count equals the inbox row's 6 (US3-1..3, 3-5) |
| Mark a general comment **Done** | Hidden by Unresolved, back with All; unmark restores; fixture log shows no write (US3-4) |
| `/` after opening F1, then `POST` fixture variant `later` and **Refresh** | Row shows "new: 1 comment, 1 review, 1 commit" (not my own comment); opening F1 clears it and marks the three items **New** inside, and a reload or Refresh within 30 minutes keeps those markers (US4-4, 4-5); a never-opened PR shows no badge (US4-1..6) |
| `/pr/lumen-works/web-app/479` | Hostile text appears as text or safe formatting; the image is a link; no script runs; the look-alike path shows visible escapes (US1-5, SC-006) |
| `/pr/harbor-co/atlas/475` (merged) | "This pull request is merged or closed, so the app no longer tracks it."; no content; its stored data is deleted (US5-5) |
| `/pr/harbor-co/atlas/9999` | "cannot be found, or your token cannot read it", with a link back (US5-6) |
| Fixture mode `rate_limited` or `unauthorized`, open F1 | Rate limit: stored copy with the time and retry time; token rejected: error, no copy (US5-2, 5-4) |
| `/pr/harbor-co/atlas/5000` (300 files) | File list in under 5 seconds; large files closed; marks replaced by "not in your inbox" (US5-8, SC-001, R12) |
| Back to inbox from a filtered inbox | The same tab, filter, search and sort (FR-001) |
| `/pr/x/y/z` | "This address is not a pull request." and no database or GitHub call |

### A4. Browser tests and gates

```text
npm run test:e2e
npm run test:visual
npm run perf
npm run sloplint
npm run check:bundle
```

Expect: all pass; axe has zero violations on every PR view in both themes; the Hallmark gate has
zero FAIL; LCP < 2.5 s, CLS < 0.1, TBT < 200 ms on F1, F2 and F6; `check:bundle` finds no Octokit,
token name, server path or Markdown package in client files. Visual baselines change only through
`npm run test:visual:update`.

### A5. Negative checks (revert each afterwards)

- Add `dangerouslySetInnerHTML` with comment text in a component: lint or the hostile-text test fails.
- Add a `mutation` document or a non-`GET` REST call in `src/server/github/`: the read-only contract
  test and the fixture server (405) fail.
- Make `replaceInbox` run the cleanup on a `partial` run: the lifecycle test fails.
- Call `recordOpen` from the loader: the "prefetch writes nothing" test fails.
- Hardcode a color in a new component: `check:tokens` fails.

Run once on 2026-12-12, each change reverted afterwards (T104). All five were caught:

| Change | Caught by |
|--------|-----------|
| `dangerouslySetInnerHTML` with a comment body in `TimelineComment.tsx` | `tests/e2e/pr-hostile.spec.ts` (4 tests fail). Lint does **not** catch it (only an unused-import warning), so the hostile-text test is the guard, not lint |
| a `mutation` document in `src/server/github/operations/pr-detail.ts` | `tests/contract/github/read-only.test.ts` |
| `complete: true` on a partial run in `fetch-run.ts` | `tests/integration/pr-lifecycle.test.ts` ("that is partial deletes nothing") |
| `recordOpenState` called inside `loadPrPage` | `tests/integration/pr-loader.test.ts` (3 tests fail, including "never writes the open baseline") |
| `bg-[#ff0000]` and `p-[13px]` in `NewMarker.tsx` | `npm run check:tokens` (2 raw values) |

## B. With your own token (Windows, real GitHub)

Not part of CI; record the date and results at the end of this file.

1. **B1**: open one of your own PRs and one awaiting your review from the inbox: header, Conversation
   and Files changed match GitHub; threads sit on the right lines with the right states (SC-002, SC-003).
2. **B2** (research R14.1): reply to a review thread on github.com from another account (or ask a
   colleague), refresh the inbox: the PR shows "new: 1 review"; if it shows nothing, note it as the
   known limit and record which kind of reply was used.
3. **B3** (contracts, file kinds): open a PR that has a binary file, an empty file and a very large
   generated file: each is explained as in A3; confirm which word GitHub's data produced for each.
4. **B4** (R14.2 to R14.5): a commit with an unlinked author e-mail, a dismissed review, a fork
   PR and a PR hidden by your repository scope: each reads normally and marks persist for the
   stored one.
5. **B5**: merge or close one of your PRs on GitHub, run **Refresh** in the inbox, open its old
   address: "merged or closed"; the PR is gone from the inbox and `pr_*` tables hold no row for it.
6. **B6**: time SC-001 (a typical PR's Conversation readable in under 3 seconds) and SC-008 (from the
   inbox to the first unresolved thread of one of your PRs in under 15 seconds, first try).
7. **B7**: disconnect the network, open a PR you opened before: the stored copy with its time
   and the out-of-date notice; open one you never opened: "needs the network for the first load" with
   Try again.

## Traceability: user story → tests

| Story | Unit | Contract | Integration | E2E |
|-------|------|----------|-------------|-----|
| US1 Conversation | markdown, text | pr-detail | pr-loader | pr-conversation, pr-hostile |
| US2 Files changed | patch, threads | pr-files, pr-detail-pages | pr-actions (viewed), pr-lifecycle | pr-files |
| US3 Panel and marks | panel, new-items | – | pr-actions (done) | pr-panel |
| US4 New badge | new-items, query-string | inbox-activity | pr-actions (recordOpen) | pr-new-badge, inbox |
| US5 States | address | pr-detail-errors, pr-detail-ended | pr-loader, pr-lifecycle | pr-states |
