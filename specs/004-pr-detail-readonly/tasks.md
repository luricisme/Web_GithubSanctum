---

description: "Task list for Feature 004: PR Detail (Read-Only)"
---

# Tasks: PR Detail (Read-Only)

**Input**: Design documents from `/specs/004-pr-detail-readonly/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (github-operations,
pr-detail-data-and-states, pr-detail-ui, ci-checks), quickstart.md

**Tests**: REQUIRED by the constitution (VIII): every user story has tests, and every page ends with
the Hallmark sloplint, accessibility and visual-regression tasks (see the "Page quality gates" block
in each story). Within a story, write the tests first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story: US1, US2 and US3 (P1), US4 (P2), then US5 (P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1 to US5)
- Paths are from the repository root (single Next.js project, `src/` + `tests/`, per plan.md)
- **[USER]** marks a step that needs the user (a real token, a decision); do not continue past it on
  your own
- Constitution rules that apply to every task: no token, secret or real GitHub data in the repository;
  no hardcoded color, font, size or spacing (tokens only; no token or `design.md` change); every
  GitHub request goes through `src/server/github/` and is a read (`query` or `GET`); no GitHub or git
  write; text from GitHub is never inserted as HTML; `src/components/**` and `"use client"` files
  never import `@/server/*`

## Shape of the work

The Foundational phase builds the whole read path once (schema, vocabulary, fixtures, the GitHub
operation, the loader), because every story reads through it. **US1 is the MVP**: after Phase 2 plus
US1, "Open in app" shows a real Conversation. US2, US3 and US4 each add to the same page and are
independent of each other (US3 needs the frame from US1; US2 and US3 both add a control to it, so
do them one after the other, not in parallel). US5 hardens the states and the lifecycle.
Pure logic with no database or UI (address, text, view-model schemas, patch parser, anchoring, panel,
new-item rule, query string) can be written in parallel from the start.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the baseline, add the few dependencies and notes everything else needs.

- [X] T001 Confirm the baseline on this branch: Node 22 (`.nvmrc`), `npm ci`, then `npm run typecheck`, `npm run lint` and `npm run test:unit` are green; add one line with the result under the "Baseline and probes" heading in specs/004-pr-detail-readonly/research.md
- [X] T002 Add the two runtime dependencies with `npm install react-markdown@^10 remark-gfm@^4 --engine-strict=false`; confirm the lockfile is the only one with `npm run lockfile:check`; read each package's `readme.md` in node_modules for the exact options used by T041 (`skipHtml`, `urlTransform`, `components`, `remarkPlugins`)
- [X] T003 [P] Add the shadcn `checkbox` component with the shadcn CLI into src/components/ui/checkbox.tsx, read the generated file to learn its real props, then edit it so it contains only token-based classes and a visible `:focus-visible`; run `npm run check:tokens`
- [X] T004 [P] Read node_modules/next/dist/docs for the exact behaviour used here and record the findings (five short bullets) in a new "Next.js notes" section of specs/004-pr-detail-readonly/research.md: `PageProps` typing for a three-segment dynamic route, `connection()` before reading the clock or database, a server action file (`"use server"`, returns plain objects), `next/link` `prefetch={false}`, and `router.refresh()` inside `useTransition`
- [X] T005 [P] Extend tests/unit/eslint-boundary.test.ts: importing `@/server/db/client` passes in `src/app/pr/actions.ts` and in `src/app/pr/[owner]/[repo]/[number]/page.tsx`, and fails in `src/components/sections/pr/PrFrame.tsx` and in any file starting with `"use client"`; no config change is expected, change eslint.config.mjs only if one of these assertions fails; also write tests/unit/pr-no-exec.test.ts: no file under `src/server/pr/`, `src/app/pr/`, `src/components/sections/pr/` or `src/lib/pr/` imports `@/server/exec`, `node:child_process` or `child_process`, or names `git`/`copilot` as a command (spec SC-005: no git command and no AI run; the test passes vacuously until those folders exist)

**Checkpoint**: dependencies installed, framework notes written, lint boundary confirmed. Nothing else changed.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The schema, vocabulary, fixtures, GitHub operation and loader that every story uses.

**CRITICAL**: complete before any user story.

### Database

- [X] T006 [P] Write tests/integration/pr-migration.test.ts and extend tests/integration/migrations.test.ts and tests/integration/db-check.test.ts: after migrate the tables `pr_open_state`, `pr_viewed_files`, `pr_done_items` and `pr_detail_cache` exist with the columns, keys and checks in data-model.md, `pull_requests.activity` defaults to `{"comments":[],"reviews":[],"commits":[]}`, `settings.diff_layout` defaults to `unified` and rejects other values, and a second migrate changes nothing
- [X] T007 Add the four tables, the `activity` column of `pull_requests` and the `diff_layout` column of `settings` to src/server/db/schema.ts exactly as in data-model.md (Drizzle; composite keys `(node_id, path)` and `(node_id, item_id)`, the lower-case index on `pr_detail_cache`, the `diff_layout` check); extend the header comment to cite specs/004-pr-detail-readonly/data-model.md
- [X] T008 Generate the migration with `npx drizzle-kit generate --name pr_detail` into drizzle/0002_pr_detail.sql; add by hand anything Drizzle did not emit (the check constraint, the expression index); run `npm run db:up`, `npm run db:migrate` twice, then `npm run test:integration` until T006 passes; update the expected tables and columns in scripts/db-check.ts

### Vocabulary and pure helpers

- [X] T009 [P] Extend tests/unit/messages.test.ts, then src/lib/inbox/messages.ts: add `pr_not_found` to `ERROR_CODES` with its copy from contracts/pr-detail-data-and-states.md; export `notTrackedCopy()` ("This pull request is merged or closed, so the app no longer tracks it." / "Open it on GitHub, or go back to the inbox.") and `storedCopyNotice(code, loadedLabel, retryAtLabel?)` (the code's sentence plus "Showing what was loaded at <time>; it may be out of date."); the existing assertions (≤ 160 characters, no technical wording, no URL or status number) must also hold for the new strings
- [X] T010 [P] Add `pr_not_found` to `GithubErrorCode` and to `isGithubErrorCode` in src/server/github/errors.ts, and a case in tests/contract/github/errors-and-guards.test.ts asserting `new GithubError("pr_not_found")` carries only its code and a fixed message
- [X] T011 [P] Write tests/unit/pr-address.test.ts, then src/lib/pr/address.ts: `parsePrAddress({ owner, repo, number })` validates `owner` against `^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$`, `repo` against `^[A-Za-z0-9._-]{1,100}$` (and rejects `.` and `..`), `number` a positive integer string up to 2,147,483,647 with no sign, decimal point, exponent or leading zeros; returns `{ owner, repo, number }` or null; `prHref(owner, repo, number, backQuery?)` builds `/pr/<owner>/<repo>/<number>` with an encoded `back`; tests include path-traversal, encoded slashes, very long and unicode look-alike values
- [X] T012 [P] Write tests/unit/pr-text.test.ts, then src/lib/pr/text.ts: `stripControl(text)` removes control characters except newline and tab; `visibleEscapes(text)` replaces bidirectional overrides and zero-width characters in a path or login by `\u{…}` escapes; `excerpt(text, 120)` returns plain first-line text with Markdown markers stripped and no cut inside a surrogate pair; `shortOid(oid)` returns 7 characters
- [X] T013 [P] Write tests/unit/pr-schema.test.ts, then src/lib/pr/schema.ts: Zod schemas and types for `PrDetail`, `TimelineEntry` (comment, review, commit), `ChangedFile`, `ReviewThread` and the `PrPageResult` union (`ready`, `ready_stored`, `not_tracked`, `error`, `invalid_address`) from data-model.md; every `url` must start with `https://github.com/` (anything else becomes null); the schema rejects a string that looks like a token (`gh[pousr]_…`, `github_pat_…`) in any field (data-model P4); the derived thread state function `threadState(thread)` returns `outdated` over `resolved` over `unresolved`

### Fixture infrastructure

- [X] T014 [P] Write tests/unit/fixture-variant.test.ts, then support `"variant": "later"` in tests/support/fixtures.ts: the format check accepts it, two files for the same request in the same variant still fail the run, and `matchFixture(fixtures, request, variant)` prefers a fixture of the given variant over the plain one (a `later` fixture is ignored when the variant is `plain`)
- [X] T015 Add the variant to tests/support/github-fixture-server.ts (`POST /__control {"variant":"later"|"plain"}`; `POST /__reset` returns to `plain`; the log entry records the variant) and `setFixtureVariant(variant)` to tests/e2e/helpers/stack.ts (depends on T014)
- [X] T016 Create tests/support/build-pr-fixtures.ts, a generator run with `npx tsx tests/support/build-pr-fixtures.ts` that writes the committed JSON fixtures, starting with shared builders (a timeline item, a review thread, a changed file, a patch from a list of lines, a GraphQL envelope, a files page) and fixtures F1 (billing-api#482), F4 (atlas#475, state `MERGED`) and F5 (atlas#9999, `pullRequest: null` with a `NOT_FOUND` error) exactly as described in contracts/ci-checks.md; all names and text are fictional (the 002 sample set); F1 has 6 unresolved threads (one outdated), 2 resolved, one range thread, one thread with 60 comments, general comments, reviews with and without text, commits, a ```suggestion block and a comment by me
- [X] T017 Extend tests/support/build-pr-fixtures.ts with F2 (web-app#1207, review list): 14 files covering modified, added, deleted, renamed with changes, renamed without changes, binary, empty and too-large-for-GitHub (no `patch`), a review by me, one thread on a path that is not among the files, and `isCrossRepository: true` (F2 is a fork PR)
- [X] T018 Extend tests/support/build-pr-fixtures.ts with F3 (web-app#479): hostile text (raw HTML with `onerror`, a `<script>` tag, `[x](javascript:alert(1))`, an image with a remote URL, control characters, a right-to-left override in a file path and in a login, a 300-character title, branch and path, 100 KB body) and no threads, so its unresolved count stays 0 like the sample row
- [X] T019 Extend tests/support/build-pr-fixtures.ts with F6 (atlas#5000, not in my lists): 300 files in four REST pages of 100 with large patches (some above 400 changed lines), 40 timeline items and 12 threads
- [X] T020 Run the generator, commit the generated JSON under tests/fixtures/github/ (names: `post-graphql-prdetail-<owner>-<repo>-<n>.json`, `post-graphql-prtimeline-….json`, `post-graphql-prreviewthreads-….json` when paging is used, `get-repos-<owner>-<repo>-pulls-<n>-files-page-<p>.json`), and update tests/fixtures/github/README.md with the `variant` field and these names; confirm the fixture format check passes on every file and none contains `authorization`, `cookie` or a token-shaped string

### GitHub operation (contract tests first, then code)

- [X] T021 [P] Write tests/contract/github/pr-detail.test.ts and tests/contract/github/pr-detail-pages.test.ts per contracts/github-operations.md "Contract tests" 1 and 2: full mapping of F1, F2, F3 (every timeline kind, thread states, outdated thread with `diffHunk`, range thread, comments over 50 flagged, null author → `ghost`, commit with no linked user shows the author name, `PENDING` review dropped, `DISMISSED` kept, unsafe URL → null, control characters stripped, `isFork` from `isCrossRepository`); a synthetic PR with 230 timeline items and 130 threads follows the cursors; 1,000 items or 500 threads set the matching `*Truncated`
- [X] T022 [P] Write tests/contract/github/pr-files.test.ts and tests/contract/github/pr-detail-ended.test.ts (tests 3 and 4): three pages of files; each file kind in the mapping table (`text`, `renamed_only`, `binary_or_empty`, `too_large`, change types incl. `copied` and `changed`); the 3,000-file limit sets `filesTruncated`; `MERGED` and `CLOSED` give `ended` and no content is read from them; an unknown state is treated as `ended / closed`
- [X] T023 [P] Write tests/contract/github/pr-detail-errors.test.ts and tests/contract/github/read-only.test.ts (tests 5 and 7): `pr_not_found` (null pull request, `NOT_FOUND` error, invalid `ref`: no request is sent), `rate_limited` with and without `retry-after`, `token_rejected`, `github_unavailable`, `network`, partial SSO returns data with `partial`; the thrown error never contains a message, URL or header from GitHub; every new GraphQL document is a `query` (use `isReadOnlyGraphql`) and the files call is a `GET`
- [X] T024 [P] Extend tests/unit/github/map.test.ts with the detail mappers (state, review verdict, authors, thread side, URL filter, control-character stripping, body cut at 65,536 characters with `bodyTruncated`) before T026 implements them
- [X] T025 Add the Zod schemas for the `PrDetail`, `PrTimeline` and `PrReviewThreads` GraphQL responses and for the REST files page to src/server/github/schemas.ts, keeping only the fields used; unknown fields are dropped and a missing optional field never throws (`safeParse` at the edge)
- [X] T026 Implement the pure detail mappers in src/server/github/map.ts per contracts/github-operations.md "Mapping rules" (reuse `mapCiState`, `mapReviewState`, `safeGithubUrl`); T024 passes
- [X] T027 Implement `fetchPrDetail(client, ref)` in src/server/github/operations/pr-detail.ts: validate `ref` with `parsePrAddress` (invalid → `GithubError("pr_not_found")` before any request), run the `PrDetail` chain (with `PrTimeline` and `PrReviewThreads` follow-ups, 10 and 5 pages at most) and the REST files chain (page 1 to 30) in parallel, return `{ kind: "open", detail, partial }` or `{ kind: "ended", state, url }`, map every failure through `toGithubError` and `NOT_FOUND`/null to `pr_not_found`; documents exactly as in contracts/github-operations.md; T021 to T023 pass
- [X] T028 Export `fetchPrDetail`, `PrDetailResult` and `RawPrDetail` from src/server/github/index.ts and update tests/unit/github/exports.test.ts to the new export list; update src/server/github/README.md (surface, "read-only: `query` documents and `GET` only")

### Loader and stored copy

- [X] T029 [P] Write tests/integration/pr-loader.test.ts per contracts/pr-detail-data-and-states.md "Tests": each row of the loader table (open + stored row → cache upsert and `ready` tracked; open + no row → nothing written and `ready` untracked; `ended` → rows of all four tables deleted and `not_tracked`; `pr_not_found` → `error`; the four recoverable errors with and without a cached copy → `ready_stored` or `error`; `token_rejected` and `sso_required` never show a copy; the cache holds no token-shaped string), plus: the loader never writes `pr_open_state`; a database failure still loads live without marks; viewed marks whose `sha` changed or whose path vanished are deleted and unchanged ones kept; done marks whose item vanished are deleted; a result over 8 MB is stored with `patches_stored = false` and its files show `not_stored`
- [X] T030 [P] Implement src/server/pr/cache.ts: `readCache(nodeId | ref)`, `writeCache(detail, loadedAt)` (validates with the T013 schema, drops patches above 8 MB and sets `patches_stored`), `deleteForPr(nodeId)` (all four tables)
- [X] T031 [P] Implement src/server/pr/marks.ts: `readMarks(nodeId)`, `pruneViewed(nodeId, files)` (delete rows whose `content_sha` differs from the file's `sha` or whose path is gone), `pruneDone(nodeId, itemIds)`, `readMarksSince(nodeId)`
- [X] T032 Implement `loadPrPage(ref, deps)` in src/server/pr/load.ts per contracts/pr-detail-data-and-states.md "Loader" (stored row by case-insensitive owner and repo, token check, live load, result table, `logSafe(code)` only); `deps` carries `getClient`, `fetchPrDetail`, `now` and the database handle; T029 passes
- [X] T033 [P] Extend tests/integration/token-leak.test.ts: after a loader run with a recognisable fake token in the environment, the token appears in no log line, no error text, no `pr_detail_cache` payload and no page result

**Checkpoint**: the GitHub operation, schema, fixtures and loader work against recorded data. No UI has changed.

---

## Phase 3: User Story 1 - Open a PR and read its Conversation (Priority: P1) 🎯 MVP

**Goal**: "Open in app" opens a real PR page with header, description and timeline, text formatted safely, and "back to inbox" restores the inbox query.

**Independent Test**: On the fixture stack, press "Open in app" on a row, check header, description and timeline of F1 against the fixture, see F3's hostile text rendered harmlessly, and come back to a filtered inbox unchanged.

### Tests for User Story 1 (write first, confirm they fail)

- [X] T034 [P] [US1] Write tests/unit/inbox-query-string.test.ts for src/lib/inbox/query-string.ts: parse and serialise the keys `tab`, `repo`, `q` (≤ 100 characters), `sort=oldest`, `drafts=hide`; defaults are omitted; unknown keys and bad values are ignored; a round trip is stable; `back` values containing other keys, nested URLs or `javascript:` collapse to the allowed keys only
- [X] T035 [P] [US1] Write tests/unit/pr-markdown.test.ts: render the Markdown component to static markup with hostile samples (raw `<script>`, `<img onerror>`, `<a href="javascript:…">`, `[x](data:text/html,…)`, an image, an HTML comment, a very deep nesting, 100 KB of text) and assert no `<script>`, no event-handler attribute, no `javascript:` or `data:` URL, no `<img>`, links carry `rel="noopener noreferrer nofollow"` and `target="_blank"`, tables, task lists, code and quotes are formatted, and the image appears as the link "Image: <alt>"; ```suggestion blocks render as "Suggested change" with no apply control; also write tests/unit/pr-header.test.ts for `PrHeader` (static markup): the **Draft** label appears exactly when the PR is a draft (no fixture PR is a draft, so this is where it is checked), the fork flag changes nothing, a 300-character title, branch and path are wrapped with their full text in the DOM, and a hostile `back` value is dropped from the back link
- [X] T036 [P] [US1] Write tests/e2e/pr-conversation.spec.ts for US1 scenarios 1 to 7 on F1 and F2: opening from a row, header fields and "Open on GitHub" link, description, time-ordered timeline with verdict words and commit entries, "No description" case, suggestion shown without an apply control, F2 (a fork PR) reads exactly like the others, `?tab=` handling
- [X] T037 [P] [US1] Write tests/e2e/pr-hostile.spec.ts on F3: no script runs (a `window.__pwned` flag stays unset), the DOM has no injected elements, the image is a link, the look-alike path and login show `\u{…}` escapes, the very long title, branch and path cause no horizontal page scroll at 375, 768 and 1280 px
- [X] T038 [P] [US1] Write tests/e2e/inbox-back.spec.ts and update tests/e2e/inbox.spec.ts: "Open in app" is a link to the PR address and the "not available yet" notice is gone; with a non-default tab, repository filter, search, sort and hide-drafts, opening a PR and pressing "Back to inbox" (and the browser Back button) shows the same query; a `back` value with unknown keys is ignored

### Implementation for User Story 1

- [X] T039 [P] [US1] Implement src/lib/inbox/query-string.ts (Zod parse, serialise, defaults omitted); T034 passes
- [X] T040 [US1] Make the inbox keep its query in the address: src/app/page.tsx parses `searchParams` with T039 and passes `initialQuery` to src/components/sections/inbox/InboxScreen.tsx, which initialises its state from it and mirrors every change with `history.replaceState`; `?state=` and `?notice=` keep working; src/components/sections/inbox/PrRow.tsx "Open in app" becomes `Button asChild` over `next/link` (`prefetch={false}`) to `prHref(..., backQuery)` and the `notify` prop and notice for it are removed (keep `notify` only if another control still uses it); T038 passes
- [X] T041 [P] [US1] Create src/components/sections/pr/Markdown.tsx (server component, no `"use client"`, no `@/server` import) with `react-markdown` and `remark-gfm` per research R6: `skipHtml`, URL filter to `http`, `https`, `mailto`, links in a new tab with `rel="noopener noreferrer nofollow"`, `img` replaced by the link "Image: <alt>", headings scaled down, code, quote, table and task-list elements styled with tokens, no class or id from the text; and src/components/sections/pr/SuggestionBlock.tsx ("Suggested change", removed lines from the `diffHunk` when known, added lines from the block, no apply control); T035 passes
- [X] T042 [P] [US1] Create the timeline components in src/components/sections/pr/: Timeline.tsx, TimelineComment.tsx, TimelineReview.tsx (verdict word + icon, summary, "N line comments"), TimelineCommit.tsx (headline, author, time, 7-character oid link), per contracts/pr-detail-ui.md "Conversation view"; GitHub content carries the `--color-source-github*` rule; every author, time, branch and path is plain text; times worded by the server (`formatRelative`, `formatExactDate`)
- [X] T043 [P] [US1] Create src/components/sections/pr/PrHeader.tsx (server): title (wrapped, full text), number, repository, `head` into `base`, Draft label, `CiBadge` and `ReviewBadge` from src/components/sections/inbox/StatusBadges.tsx, "Open on GitHub" (new tab, `rel="noopener noreferrer"`) and the "Back to inbox" link built from the re-parsed `back` value (T039; invalid → plain `/`)
- [X] T044 [US1] Create src/components/sections/pr/PrFrame.tsx (`"use client"`): the existing `tabs` component with both panels mounted (`forceMount`, inactive one `hidden`), the tab mirrored into `?tab=` with `history.replaceState`, per-panel scroll offset saved and restored; it renders only the views it is given, so in this story only Conversation exists and no tab strip is shown until T063 adds Files; receives server-rendered children, never Markdown strings
- [X] T045 [P] [US1] Create src/components/sections/pr/PrBodySkeleton.tsx (project `Skeleton`, reserves the height of a typical Conversation, no layout shift) and src/components/sections/pr/PrState.tsx for `error` and `invalid_address` (sentence and next step from messages.ts, "Back to inbox", "Try again" only for `network`, `rate_limited`, `github_unavailable`; no Hairline figure, no URL, token or stack)
- [X] T046 [US1] Create src/app/pr/[owner]/[repo]/[number]/page.tsx (server): `await connection()`, parse params with `parsePrAddress` (invalid → `PrState` with no database or GitHub call), read the stored row for the header, render `PrHeader` immediately and the body inside `<Suspense fallback={<PrBodySkeleton />}>` awaiting `loadPrPage` (T032), render description and `Timeline` through `Markdown`; with no stored row the whole page waits for the live load; keep the title outside the Suspense boundary and verify on the fixture stack that view-source of F1 contains the title text (research R3: 003 saw the LCP wait for a swapped shell); T036 and T037 pass
- [X] T047 [US1] Add `micromark` and `mdast-util` to the forbidden list in scripts/check-bundle.mjs and update tests/unit/check-bundle.test.ts; run `npm run build` then `npm run check:bundle`: no Markdown package, Octokit, token name or server path in client files

### Page quality gates for User Story 1 (constitution IV, VI, VII, VIII)

- [X] T048 [US1] Create scripts/pr-pages.mjs exporting `PR_PAGES` (F1, F3 and `/pr/x/y/z` for now), add the same views to tests/e2e/helpers/views.ts, make scripts/sloplint-gate.mjs render `PR_PAGES`, and extend tests/unit/tooling.test.ts to compare the two lists; then run `npm run sloplint` on the fixture stack (zero FAIL; fix or waive each REFLEX in writing in the code with a reason)
- [X] T049 [US1] Check accessibility: add the PR views to tests/e2e/a11y.spec.ts (axe, zero violations, light and dark), tests/e2e/keyboard.spec.ts (header, tabs, content in order, visible `:focus-visible`, no trap) and tests/e2e/responsive.spec.ts (375, 768, 1280 px, no horizontal page scroll); add a `loopback` assertion in tests/e2e/loopback.spec.ts that the PR route answers 421 to a foreign `Host`
- [X] T050 [US1] Add visual baselines `pr-conversation` (F1), `pr-hostile` (F3) and `pr-invalid` at 375, 768 and 1280 px in light and dark with `npm run test:visual:update` (tests/e2e/visual.spec.ts), and regenerate the inbox baselines (the row action is now a link)

**Checkpoint**: US1 is fully functional and testable on its own. Demo here.

---

## Phase 4: User Story 2 - Read the changes in Files changed, with threads inline (Priority: P1)

**Goal**: A Files changed view with the file list, unified and split diffs, collapse, viewed marks and review threads inline in every state.

**Independent Test**: Open F1 and F2 on the fixture stack; check the file list and totals, both layouts, collapse and viewed (persisting across reload), each thread under its line with its state, the outdated thread at its file, and each unusual file explained.

### Tests for User Story 2 (write first, confirm they fail)

- [X] T051 [P] [US2] Write tests/unit/pr-patch.test.ts for src/lib/pr/patch.ts: parse hunks with old and new line numbers, `\ No newline at end of file`, additions-only and deletions-only hunks, multiple hunks, an empty patch; the split pairing of removed and added lines (unequal runs, context lines); a patch of 3,000 lines parses in under 50 ms
- [X] T052 [P] [US2] Write tests/unit/pr-threads.test.ts for src/lib/pr/threads.ts: `RIGHT` threads attach to the new line number and `LEFT` to the old, a range attaches under its last line, an outdated thread (no current line) goes to the end of its file with its `diffHunk`, a thread whose path is not among the files lands in the "not in this diff" group, several threads on one line keep their order, and no thread is ever dropped (the counts in equal the counts out)
- [X] T053 [P] [US2] Write tests/integration/pr-actions.test.ts for `setViewed` and `setDiffLayout` (the `setDone` and `recordOpen` cases are added in T068 and T080): `setViewed` inserts and deletes the `pr_viewed_files` row with the cached file's `sha`, refuses a `nodeId` that is not in `pull_requests`, a `path` not in the cached file list and malformed input (Zod), and never calls GitHub; `setDiffLayout` accepts `unified` and `split` only
- [X] T054 [P] [US2] Write tests/e2e/pr-files.spec.ts for US2 scenarios 1 to 8: totals and file list with change types, unified and split (the choice persists after reload and for the next PR; at 375 px split falls back to unified with a note), collapse, Viewed with counter and persistence, switching to Conversation and back keeps the Files scroll position and the other way round (spec FR-003), the viewed mark cleared when the file changes (use the `later` variant of F2, tagged `@stateful`), thread boxes under their lines with state words, resolved collapsed and expandable, outdated at its file with its code, "Threads on files not in this diff", the four explained file kinds, a closed-by-default large file, and that the fixture log shows no request other than reads

### Implementation for User Story 2

- [X] T055 [P] [US2] Implement src/lib/pr/patch.ts (`parsePatch`, `pairForSplit`); T051 passes
- [X] T056 [P] [US2] Implement src/lib/pr/threads.ts (`placeThreads(files, threads)` returning per-file line anchors, per-file outdated threads and the orphan group); T052 passes
- [X] T057 [P] [US2] Add `diffLayout` to the settings read and write in src/server/settings/store.ts and src/lib/settings/schema.ts (enum `unified` | `split`, default `unified`), with a case in tests/integration/settings-store.test.ts
- [X] T058 [US2] Create src/app/pr/actions.ts (`"use server"`): shared Zod input parsing, a result type `{ ok: true } | { ok: false, code }` with plain-words reasons, `setViewed` (reads the cached file `sha`, validates path and `nodeId`) and `setDiffLayout`; they write only to the local database and never throw to the client; T053 passes
- [X] T059 [P] [US2] Create src/components/sections/pr/DiffTable.tsx (server): a real `<table>` with old and new line-number columns, a sign column and code with `white-space: pre`, unified and split variants, rows styled with `--color-diff-add*`, `--color-diff-remove*`, `--color-diff-context*`, the code area scrolling inside its own container, long lines never cut; thread boxes are rendered as extra rows under their line
- [X] T060 [P] [US2] Create src/components/sections/pr/ThreadBox.tsx, ThreadComment.tsx and ThreadState.tsx per contracts/pr-detail-ui.md "Files changed view": state words **Unresolved**, **Resolved**, **Outdated** with an icon (role colors recorded in a comment as a reuse for `/hallmark audit`), comments with author, time and Markdown body, "resolved by <login>", "N more comments on GitHub", resolved collapsed and expandable, outdated showing its `diffHunk` above the comments, one `id` per thread for jumping
- [X] T061 [P] [US2] Create src/components/sections/pr/ViewedToggle.tsx and LayoutToggle.tsx (`"use client"`): optimistic toggles calling `setViewed` and `setDiffLayout` in `useTransition`, reverting with a `role="status"` message when the action returns `ok: false`; Viewed is the shadcn `checkbox` with the accessible name "Viewed (local)"; Layout is two buttons with `aria-pressed`, split falling back to unified below 768 px with a one-line note
- [X] T062 [US2] Create src/components/sections/pr/FileList.tsx, FileSection.tsx (native `<details>`, summary with path, change type, counts, Viewed checkbox that does not toggle the disclosure, thread count; closed above 400 changed lines or after 1,500 rendered lines; marking viewed closes it) and FilesView.tsx (summary line "N files · +A −D · V viewed", the list, the sections, the explained sentences for `renamed_only`, `binary_or_empty`, `too_large` and `not_stored`, the "not in this diff" group, the partial-list sentence)
- [X] T063 [US2] Add the Files changed view to src/app/pr/[owner]/[repo]/[number]/page.tsx and PrFrame (the tab strip now shows both tabs; tab count in the label), passing viewed marks and the diff layout from the loader and settings; for an untracked PR show the one-line "This pull request is not in your inbox, so marks are not saved." instead of the checkboxes; T054 passes

### Page quality gates for User Story 2

- [X] T064 [US2] Add F2 and the Files changed address (`?tab=files`) of F1 and F2 to `PR_PAGES` (scripts/pr-pages.mjs, tests/e2e/helpers/views.ts) and run `npm run sloplint` (zero FAIL; REFLEX fixed or waived with a reason)
- [X] T065 [US2] Check accessibility: extend tests/e2e/a11y.spec.ts, keyboard.spec.ts and responsive.spec.ts to the Files changed views (axe in both themes; the `<summary>` and the Viewed checkbox are both keyboard reachable and the checkbox does not toggle the disclosure; code areas scroll but the page does not; reduced motion) and tests/e2e/inp.spec.ts (INP < 200 ms when toggling Viewed and expanding a large file)
- [X] T066 [US2] Add visual baselines `pr-files-unified` (F1) and `pr-files-split` (F2, 768 and 1280 px only) at 375, 768 and 1280 px in light and dark with `npm run test:visual:update`

**Checkpoint**: US1 and US2 both work independently.

---

## Phase 5: User Story 3 - Find and follow threads and general comments (Priority: P1)

**Goal**: A side panel to filter and jump between threads and general comments, with a local done mark on general comments.

**Independent Test**: On F1, use the panel to filter Unresolved and All, jump to a thread and a general comment, mark a general comment done and see it leave the Unresolved filter; nothing reaches GitHub and the marks survive a reload.

### Tests for User Story 3 (write first, confirm they fail)

- [X] T067 [P] [US3] Write tests/unit/pr-panel.test.ts for src/lib/pr/panel.ts: entries derived from threads and general comments (comments and review summaries; a review with no summary text is not an entry) with `where`, `excerpt`, `replies`, `state`; threads first in file and line order, then general comments in time order; the `unresolved` filter keeps unresolved threads and general entries not marked done, `all` keeps everything; an outdated thread that is also resolved counts as resolved; the default filter is `unresolved` for `mine`, `all` for `review` and for a PR not in my lists; the unresolved count equals the count of threads with `isResolved === false`
- [X] T068 [P] [US3] Extend tests/integration/pr-actions.test.ts with `setDone`: inserts and deletes the `pr_done_items` row, refuses a `nodeId` that is not stored, an `itemId` that is not a general comment or review in the cached timeline, a thread comment id, and malformed input
- [X] T069 [P] [US3] Write tests/e2e/pr-panel.spec.ts for US3 scenarios 1 to 6: defaults per list (Unresolved on #482, All on #1207), entry content, jump (tab switches, the file's `<details>` opens, the target is scrolled into view and focused, `aria-current` on the entry, Escape returns focus to the entry), Done toggle hides and restores a general comment under Unresolved, persists after reload, unmark works, the unresolved count equals the inbox row's 6, keyboard-only use, `<details>` panel at 375 px, and no request to GitHub other than reads

### Implementation for User Story 3

- [X] T070 [P] [US3] Implement src/lib/pr/panel.ts (`buildPanelEntries`, `filterEntries`, `defaultFilter`); T067 passes
- [X] T071 [US3] Add `setDone` to src/app/pr/actions.ts; T068 passes
- [X] T072 [P] [US3] Create src/components/sections/pr/DoneToggle.tsx (`"use client"`, optimistic, accessible name "Done (local)", revert with `role="status"` on failure) and use it in TimelineComment.tsx and TimelineReview.tsx (review: only when it has summary text); for an untracked PR it is not rendered
- [X] T073 [US3] Create src/components/sections/pr/ThreadPanel.tsx (`"use client"`): header with count, the **Unresolved | All** group, entries as buttons with `where`, author, excerpt, reply count, state word and **New** slot, "General" subheading, "General comments (n)" label; below 1024 px it is a closed `<details>` above the view; extend PrFrame.tsx with the jump behaviour (switch tab, open the file's `<details>`, scroll with `scroll-margin` below the header, focus the target with `tabindex="-1"`, `aria-current`, Escape returns focus; instant scroll under `prefers-reduced-motion`)
- [X] T074 [US3] Wire the panel and `DoneToggle` marks into src/app/pr/[owner]/[repo]/[number]/page.tsx (entries from `buildPanelEntries`, default filter from the PR's list, done marks from the loader); T069 passes

### Page quality gates for User Story 3

- [X] T075 [US3] Run `npm run sloplint` over `PR_PAGES` again with the panel in place (zero FAIL; REFLEX fixed or waived with a reason)
- [X] T076 [US3] Check accessibility: extend a11y.spec.ts, keyboard.spec.ts and responsive.spec.ts for the panel (axe in both themes with the panel open, tab order header → tabs → panel → view, focus after a jump, `<details>` at 375 px, reduced motion)
- [X] T077 [US3] Add visual baselines `pr-panel-open` (F1; at 375 px the opened `<details>`) at 375, 768 and 1280 px in light and dark, and regenerate `pr-conversation` and `pr-files-unified`

**Checkpoint**: US1, US2 and US3 all work independently.

---

## Phase 6: User Story 4 - See what is new since I last opened a PR (Priority: P2)

**Goal**: A **new** badge in the inbox with kinds and counts, cleared by opening the PR, and **New** markers inside the PR for the items that were new.

**Independent Test**: On the fixture stack open F1, switch the fixture to variant `later`, press Refresh in the inbox, see "new: 1 comment, 1 review, 1 commit" (not my own comment), open F1 and see the badge cleared and the three items marked **New**; a never-opened PR shows no badge.

### Tests for User Story 4 (write first, confirm they fail)

- [X] T078 [P] [US4] Write tests/unit/pr-new-items.test.ts for src/lib/pr/new-items.ts: `countNew(activity, openedAt)` counts times later than `openedAt` per kind, caps at 100, returns zeros with no `openedAt`; `isNewItem(item, marksSince, viewerLogin)` (later than `marksSince`, author differs from the viewer case-insensitively, a ghost counts as someone else, no `marksSince` → false); `nextOpenState(previous, loadedAt)` (first opening → `openedAt = loadedAt`, `marksSince = null`; within 30 minutes of the previous `openedAt` → `marksSince` unchanged; after 30 minutes → `marksSince` = previous `openedAt`; a `loadedAt` earlier than the previous `openedAt` never moves it back)
- [X] T079 [P] [US4] Write tests/contract/github/inbox-activity.test.ts (contract test 6), building its search payloads in the test with a new `searchNode({ activity, … })` builder that you add to tests/support/build-pr-fixtures.ts as part of this task (so the test does not wait for the generated fixtures of T084): activity lists exclude my comments, reviews and commits (author or committer login), a null author counts as someone else's, pending reviews and null `submittedAt` are skipped, lists are ascending and capped at the newest 100, and the existing inbox fixtures still map unchanged (including the CI state through the `lastCommit` alias)
- [X] T080 [P] [US4] Extend tests/integration/pr-actions.test.ts with `recordOpen`: first opening, same visit (reload or Refresh), new visit after 30 minutes, refusal of a `nodeId` not in `pull_requests`, a `loadedAt` older than 24 hours or more than one minute in the future; and extend tests/unit/inbox-view.test.ts so `loadInboxView` fills `newActivity` from `activity` and `pr_open_state` (zeros with no row, capped at 100)
- [X] T081 [P] [US4] Write tests/e2e/pr-new-badge.spec.ts (`@stateful`, `resetStack()` in `beforeEach`) for US4 scenarios 1 to 7: no badge before the first opening, opening clears it and a second visit marks new items, variant `later` plus Refresh shows "new: 1 comment, 1 review, 1 commit" (my own comment excluded), the badge is read in words by assistive technology and does not depend on color, the badge is correct with the fixture GitHub stopped, a stored-copy view does not call `recordOpen` (the baseline stays), and the **New** markers appear in the timeline, a thread and the panel

### Implementation for User Story 4

- [X] T082 [P] [US4] Implement src/lib/pr/new-items.ts (`countNew`, `isNewItem`, `nextOpenState`); T078 passes
- [X] T083 [US4] Extend the inbox fetch with activity: add the `commits(last: 100)`, `comments(last: 100)` and `reviews(last: 100)` selections to the `InboxSearch` document in src/server/github/operations/pull-requests.ts (keep the existing `commits(last: 1)` under the alias `lastCommit` and update the mapper and Zod schema in src/server/github/schemas.ts and src/server/github/map.ts), build `PullRequestRecord.activity` per contracts/github-operations.md "InboxSearch change", persist it as the `activity` column in src/server/inbox/store.ts (`toRow`); T079 passes and the 003 contract tests still pass
- [X] T084 [P] [US4] Update the sample set and the seed: add `newActivity` to `samplePrSchema`/`inboxRowSchema` in src/lib/inbox/schema.ts (counts per kind, all zero by default; the 002 `new` label maps to non-zero sample counts), add a small `activity` description to the entries in src/lib/inbox/sample-data.ts, make tests/support/seed-from-sample.ts emit the matching `comments`, `reviews` and `commits` connections in the `InboxSearch` fixtures (reusing the `searchNode` builder from T079), add the `later` variant of those fixtures and of F1 and F2 to tests/support/build-pr-fixtures.ts (one extra comment, review and commit by someone else and one comment by me on F1; one commit on F2), regenerate the JSON, and keep tests/unit/sample-data.test.ts and seed-from-sample.test.ts green
- [X] T085 [US4] Compute the badge on the server: src/lib/inbox/rows.ts adds `newActivity` to the row (zeros when absent), src/server/inbox/view.ts reads `pr_open_state` (new `readOpenStates()` in src/server/inbox/store.ts) and each row's `activity` and fills it with `countNew`; T080 (view part) passes
- [X] T086 [P] [US4] Add `NewBadge` to src/components/sections/inbox/StatusBadges.tsx and use it in PrRow.tsx after the title: the word **new** plus kinds and counts in words ("new: 2 comments, 1 commit", "100+" at the cap), an `aria-label` repeating it as a sentence, `--color-label-new*`, hidden when all counts are zero
- [X] T087 [US4] Add `recordOpen` to src/app/pr/actions.ts using `nextOpenState` and a new src/server/pr/open-state.ts (read, upsert in one statement), refusing as in the contract; T080 (action part) passes
- [X] T088 [P] [US4] Create src/components/sections/pr/OpenTracker.tsx (`"use client"`, renders nothing): on mount, once, calls `recordOpen({ nodeId, loadedAt })` only when the page shows live data (not a stored copy) for a stored PR
- [X] T089 [US4] Mark new items inside the PR: the loader returns `marksSince`; the page computes `isNew` per timeline entry, thread comment and panel entry with `isNewItem`; create src/components/sections/pr/NewMarker.tsx (the word **New** with `--color-label-new*`, not color alone) and show it in Timeline*.tsx, ThreadComment.tsx and ThreadPanel.tsx; mount `OpenTracker` in the page; T081 passes

### Page quality gates for User Story 4

- [X] T090 [US4] Run `npm run sloplint` over `/` and `PR_PAGES` (zero FAIL; REFLEX fixed or waived with a reason); check accessibility with axe in both themes on the inbox with badges and on the PR with **New** markers (extend a11y.spec.ts and keyboard.spec.ts); add visual baselines `pr-conversation-new` and the inbox `ready-new` at 375, 768 and 1280 px in light and dark and regenerate the inbox `ready` baselines

**Checkpoint**: US1 to US4 all work independently.

---

## Phase 7: User Story 5 - Honest states while reading (Priority: P3)

**Goal**: Load time and Refresh, stored copy when GitHub cannot be reached, plain-words states for merged or closed, not found, rate limit and partial results, and cleanup of everything stored for a PR that is gone.

**Independent Test**: With recorded responses simulate offline, rate limit, PR merged, not found, partial and a 300-file PR, and check the message and next step of each, and that a successful fetch removes stored data of PRs that left the lists.

### Tests for User Story 5 (write first, confirm they fail)

- [X] T091 [P] [US5] Write tests/integration/pr-lifecycle.test.ts per data-model P1: a `success` fetch deletes the rows of all four tables for every `node_id` not in the new lists and keeps the others; a `partial` run deletes nothing; a `failed` run changes nothing; a forced error inside the transaction leaves old data intact (atomic); a PR that is merged and opened is purged at once; a PR that comes back later starts again as "never opened"
- [X] T092 [P] [US5] Write tests/e2e/pr-states.spec.ts (`@stateful`, `resetStack()` in `beforeEach`) for US5 scenarios 1 to 8: loaded time and Refresh with progress and no second request, stored copy with its time and the out-of-date notice when GitHub fails (fixture mode `server_error`/`rate_limited` after a first successful open) and Try again, rate limit with its retry time and no retry loop, first load with no copy ("needs the network for the first load" with Try again), `token_rejected` shows no copy, F4 merged ("no longer tracked", no content, links to GitHub and the inbox), F5 not found, `/pr/x/y/z` invalid, partial SSO notice, F6 (300 files) with a usable file list in under 5 seconds, large files closed, and the "not in your inbox, so marks are not saved" line; two browser tabs on F1 show the same viewed and done marks after a reload; clicking PR A then PR B in quick succession ends on PR B and never shows A's content (spec edge cases); and after a stored-copy view the inbox badge is unchanged (spec US5-2)

### Implementation for User Story 5

- [X] T093 [US5] Add the cleanup of data-model P1(a) to `replaceInbox` in src/server/inbox/store.ts behind a new `complete: boolean` input (one `DELETE … WHERE node_id NOT IN (SELECT node_id FROM pull_requests)` per table, after the new rows are inserted, in the same transaction) and pass `complete: !isPartial` from `fetchAndStore` in src/server/inbox/fetch-run.ts; T091 passes and the 003 fetch-run tests still pass
- [X] T094 [P] [US5] Create src/components/sections/pr/LoadedLine.tsx (server: "Loaded 14:32", exact date on hover, focus and for assistive technology) and RefreshDetail.tsx (`"use client"`: `router.refresh()` inside `useTransition`, "Refreshing…", disabled while running, `aria-live="polite"` status, no second request while one runs)
- [X] T095 [P] [US5] Create src/components/sections/pr/PrNotice.tsx for `ready_stored` (the failure sentence, "Showing what was loaded at <time>; it may be out of date." from `storedCopyNotice`, **Try again**, retry time and disabled button for a rate limit) and for the partial notice (existing wording), reusing the 003 FetchNotice styling and roles with text and icon; and add the `not_tracked` variant to PrState.tsx (`notTrackedCopy()`, "Open on GitHub", "Back to inbox", no content)
- [X] T096 [US5] Wire every result into src/app/pr/[owner]/[repo]/[number]/page.tsx: `ready_stored` shows `PrNotice` plus the stored content and does **not** mount `OpenTracker`; `not_tracked` and `error` render `PrState`; `LoadedLine` and `RefreshDetail` appear for `ready` and `ready_stored`; `pr_not_found`, `rate_limited` (with `retryAt`), `network`, `github_unavailable`, `token_rejected`, `sso_required`, `not_connected` and `database_unavailable` use their copy; T092 and T091 pass
- [X] T097 [US5] Verify the size and speed budget on F6: record the time to a usable file list on the fixture stack in specs/004-pr-detail-readonly/research.md under R13 (target under 5 seconds); if it is slower, apply the documented first fallback (lazy diffs of closed files from the stored copy through a route handler, `src/app/pr/diff/route.ts`) and say so in R13

### Page quality gates for User Story 5

- [X] T098 [US5] (the stored-copy and partial views are forced through the fixture control in the e2e helpers `tests/e2e/helpers/pr-states.ts`, not listed in `PR_PAGES`, so the Hallmark gate renders F4 and F5 only) Add F4, F5 and the stored-copy and partial views to `PR_PAGES` and `tests/e2e/helpers/views.ts` (forced through the fixture control where needed), run `npm run sloplint` (zero FAIL; REFLEX fixed or waived with a reason), and run `npm run check:hairline` (no figure on any PR page)
- [X] T099 [US5] Check accessibility for every state in both themes (axe, the notice and Refresh status are `role="status"`/`aria-live`, keyboard operation of Try again and Back to inbox, reduced motion) in tests/e2e/a11y.spec.ts and keyboard.spec.ts
- [X] T100 [US5] (`pr-error` captures the GitHub-unavailable error, since the rate-limit text holds a real-clock time; `pr-skeleton` is not captured because Next sometimes sends the response headers only after the load finishes, so the skeleton cannot be shot reliably) Add visual baselines `pr-notice-stored`, `pr-notice-partial`, `pr-error` (rate limited, no stored copy), `pr-not-tracked`, `pr-not-found`, `pr-skeleton` at 375, 768 and 1280 px in light and dark where the theme changes the screen, with `npm run test:visual:update`

**Checkpoint**: All user stories are independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, budgets, the design audit and the checks that span stories.

- [X] T101 [P] Update docs/product.md: add decision **D18** (PR detail loads live; stored only while the PR is open and in my lists; a merged or closed PR is not shown; "new" means since I last opened the PR; the panel defaults to Unresolved on my PRs and All on PRs awaiting my review; viewed and done marks are local only) and tick the 004 row if the roadmap marks progress
- [X] T102 [P] (F6 is left out of Lighthouse by decision; its TBT is recorded as an exception in research.md R13) Add the three fixture PR pages F1, F2 and F6 to the URL list in lighthouserc.json; run `npm run perf` (LCP < 2.5 s, CLS < 0.1, TBT < 200 ms on each), confirm Lighthouse names the title in the header as the LCP element on F1, and record the numbers in the pull request description
- [X] T103 Run `/hallmark audit` on the PR page (Conversation and Files changed) and the inbox with badges; address the report; confirm in writing in the code comments (ThreadState.tsx, NewBadge, NewMarker.tsx) whether the reuse of `--color-label-changed*`, `--color-ci-none*` and `--color-ci-pending*` for thread states stands, and open a dedicated design spec instead of changing tokens if it does not (plan.md, Constitution Check III)
- [X] T104 [P] Verify the negative checks in quickstart.md A5 once (each reverted afterwards): `dangerouslySetInnerHTML` with comment text, a `mutation` document, `replaceInbox` cleanup on a partial run, `recordOpen` called from the loader, a hardcoded color; record that each was caught
- [X] T105 Run the whole of quickstart.md part A on the fixture stack and note any divergence; run `npm run verify` (typecheck, lint, format, tokens, contrast, hairline, unit, build, bundle, e2e, perf, sloplint) until green; confirm `git diff` has no token value, no real GitHub text and no change to `src/styles/tokens.css` or `design.md` (spec SC-010)
- [X] T106 [USER] On your own machine with your real token run quickstart.md part B (B1 to B7): your own PR and one awaiting your review open correctly (SC-002, SC-003); a reply to a thread made on github.com arrives as "new: 1 review" (research R14.1); a binary file, an empty file and a very large file are each explained (the `binary_or_empty` and `too_large` mapping); a commit with an unlinked author e-mail, a dismissed review, a fork PR and a PR hidden by your repository scope read normally; a merged PR is "no longer tracked" after Refresh; time SC-001 and SC-008; offline stored copy and first-load behaviour; record the date and the results at the end of specs/004-pr-detail-readonly/quickstart.md and any fix in research.md under R14
- [X] T107 Open the feature pull request and confirm every CI job and `ci-gate` is green; confirm no job was added and `ci-gate`'s `needs` list is unchanged; the description lists: the two new dependencies and why they are not a UI library (Constitution II), each REFLEX waiver with its reason, the 21st MCP note (skipped: needs browser sign-in), the thread-state token reuse and the audit outcome, the Lighthouse numbers, the F6 timing, the changes made to the spec during planning and analysis (US5-6, FR-002, US2-7 and FR-012, US4-5 and FR-019, US5-2 and FR-018, SC-001, the new FR-030) and the `binary_or_empty` decision

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup; **blocks every story**. Inside it: T006 → T007 → T008 (database); T014 → T015 and T016 → T017 → T018 → T019 → T020 (fixtures); T021 to T024 (tests) before T025 → T026 → T027 → T028 (operation); T029 before T030 to T032; T013 before T030 and T032; T012 before T026.
- **US1 (Phase 3)** depends on Phase 2. T039 before T040; T041 to T043 and T045 before T046; T044 before T046; T047 after T041.
- **US2 (Phase 4)** depends on US1 (it adds a view to the frame and the page). T055 to T057 before T058 to T062; T062 before T063.
- **US3 (Phase 5)** depends on US1 and US2 (the panel jumps into Files changed and shares `actions.ts`, `PrFrame.tsx` and the page).
- **US4 (Phase 6)** depends on US1 (and on US2 and US3 for the markers in threads and the panel, T089).
- **US5 (Phase 7)** depends on US1; its states and notices wrap the pages built in US1 to US4.
- **Polish (Phase 8)** depends on all stories.

### Within Each User Story

- Tests are written first and must fail before implementation.
- Pure libraries (`src/lib/pr/`, `src/lib/inbox/`) before server code, server code before components, components before the page wiring.
- The three page quality gates (sloplint, accessibility, visual) close each story.

### Parallel Opportunities

- Setup: T003, T004 and T005 together.
- Foundational: T006 with T009 to T013 and T014; T021 to T024 together; T030 and T031 together; T033 once T032 exists.
- US1: T034 to T038 together; T039, T041, T042, T043 and T045 together.
- US2: T051 to T054 together; T055, T056 and T057 together; T059, T060 and T061 together.
- US3: T067 to T069 together; T070 and T072 together.
- US4: T078 to T081 together; T082, T084 and T086 together.
- US5: T091 and T092 together; T094 and T095 together.
- Polish: T101, T102 and T104 together.

### Parallel Example: Foundational contract tests

```bash
Task: "tests/contract/github/pr-detail.test.ts and pr-detail-pages.test.ts (T021)"
Task: "tests/contract/github/pr-files.test.ts and pr-detail-ended.test.ts (T022)"
Task: "tests/contract/github/pr-detail-errors.test.ts and read-only.test.ts (T023)"
Task: "tests/unit/github/map.test.ts detail mappers (T024)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Complete Phase 1: Setup.
2. Complete Phase 2: Foundational (the read path on recorded data, no UI).
3. Complete Phase 3: User Story 1.
4. **STOP and VALIDATE**: quickstart A3 rows for US1; the three page quality gates green.
5. Demo: "Open in app" shows a real Conversation, safe text, back to a filtered inbox.

### Incremental Delivery

1. Setup + Foundational → read path ready.
2. US1 → Conversation (MVP).
3. US2 → Files changed with threads and viewed marks.
4. US3 → panel, jump and done marks.
5. US4 → new badge and New markers.
6. US5 → honest states and cleanup.
7. Polish → audit, budgets, real-token run, pull request.

### Notes

- [P] tasks = different files, no dependencies on incomplete tasks.
- Commit after each task or logical group; never commit a fixture copied from a real response.
- Do not change a token or `design.md`; if a state label needs a new role, stop and open a design spec.
- Do not add any GitHub write, any AI call or any git command; the fixture server answers only reads.

## Syntax colouring (added 2027-01-02, FR-031, research R15)

- [X] T106 Write tests/unit/pr-highlight.test.ts, then src/lib/pr/highlight.ts (`highlightHunks`)
- [X] T107 Add `--color-syntax-*` to tokens.css, globals.css, contrast-pairs.json and design.md
- [X] T108 Use it in DiffTable.tsx and DiffRows.tsx
- [X] T109 Run the affected checks and the Files changed e2e; update visual baselines
