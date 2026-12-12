# Contract: fixtures, tooling and CI changes

Feature 003 built the fixture stack (`npm run stack:fixture`: a local stand-in for GitHub, a
migrated and seeded database, `next start`). This feature extends it; it adds **no CI job** and
does not change the `ci-gate` `needs` list (as in 002 and 003). End-to-end tests never reach the
real GitHub API (Constitution XIV).

## Fixture PRs

All names are fictional (the 002 sample set). Fixtures are hand-written in the recorded format
(`tests/fixtures/github/README.md`) so no real content is committed.

| Key | Address | In my lists | Purpose |
|-----|---------|-------------|---------|
| F1 | `/pr/lumen-works/billing-api/482` | mine | Threads in every state (6 unresolved, one of them outdated; 2 resolved; one range thread; one with over 50 comments), general comments, a review with and without text, commits, a suggestion block, a done-markable comment. Its unresolved count equals the inbox row's 6 (SC-002). |
| F2 | `/pr/lumen-works/web-app/1207` | review | 14 files: modified, added, deleted, renamed with changes, renamed without changes, binary, empty, too large; several threads including one on a file not in the diff. A review by me exists. It is a **fork PR** (`isCrossRepository: true`), to prove nothing here depends on where the head branch lives (spec US1-7). |
| F3 | `/pr/lumen-works/web-app/479` | mine | Hostile text: raw HTML and script-like attributes, `javascript:` link, an image, control characters, a right-to-left override in a path and a login, very long title, branch and path. |
| F4 | `/pr/harbor-co/atlas/475` | mine (stale row) | Detail answers `MERGED`: the `not_tracked` result and the cleanup. |
| F5 | `/pr/harbor-co/atlas/9999` | no | `pullRequest: null` with `NOT_FOUND`. |
| F6 | `/pr/harbor-co/atlas/5000` | no | Open PR with 300 files and large patches; tests untracked (no marks, nothing stored) and SC-001's 5 seconds. |

Fixture file names follow the existing rule, by operation and variables:
`post-graphql-prdetail-<owner>-<repo>-<n>.json`, `post-graphql-prtimeline-….json`,
`get-repos-<owner>-<repo>-pulls-<n>-files-page-<p>.json`. The search fixtures
(`post-graphql-inboxsearch-*.json`) gain the `commits`, `comments` and `reviews` connections;
`tests/support/seed-from-sample.ts` generates them from the sample set so the inbox rows and the
details cannot disagree (the sample entries gain a small `activity` description).

## Fixture format and server changes

- **`variant`**: a fixture file may carry `"variant": "later"`. `tests/support/fixtures.ts` accepts
  it (and keeps failing on duplicates within one variant). `matchFixture` prefers a fixture of the
  current variant over the plain one for the same request.
- **Control endpoint**: `POST /__control` accepts `{"variant":"later"|"plain"}` in addition to
  `{"mode":…}`; `POST /__reset` returns to `plain` and `ok`. `tests/e2e/helpers/stack.ts` gains
  `setFixtureVariant()`.
- **Read-only proof**: the fixture server's existing guard and log are unchanged; the new tests
  assert the log has only `GET` and read-only `POST /graphql`, and no operation outside the
  recorded set (SC-005).
- **Later variant content**: F1 gains one comment, one review and one commit by someone else and
  one comment by me; F2 gains one commit. The `InboxSearch` fixtures gain the matching activity.

## Tests (every user story has tests; Constitution VIII)

| Layer | Files (new unless noted) | Covers |
|-------|---------------------------|--------|
| Unit | `tests/unit/pr-patch.test.ts`, `pr-threads.test.ts`, `pr-panel.test.ts`, `pr-new-items.test.ts`, `pr-address.test.ts`, `pr-markdown.test.ts`, `pr-text.test.ts`, `pr-header.test.ts`, `pr-no-exec.test.ts`, `inbox-query-string.test.ts`, `github/exports.test.ts` (changed) | Patch parsing and split pairing; anchoring (right, left, range, outdated, file missing); panel entries and filters; new-item rule; address validation; Markdown safety with hostile samples; text escapes; header rendering (Draft label, fork, very long values; draft has no fixture PR, so this test is where it is checked); no process spawning or git/AI import in this feature's code (SC-005); query string; module surface |
| Contract | `tests/contract/github/pr-detail.test.ts`, `pr-detail-pages.test.ts`, `pr-files.test.ts`, `pr-detail-ended.test.ts`, `pr-detail-errors.test.ts`, `inbox-activity.test.ts`, `read-only.test.ts` | [github-operations.md](./github-operations.md) list |
| Integration | `tests/integration/pr-loader.test.ts`, `pr-actions.test.ts`, `pr-lifecycle.test.ts`, `pr-migration.test.ts` (and `migrations.test.ts`, `db-check.test.ts`, `token-leak.test.ts` extended) | [pr-detail-data-and-states.md](./pr-detail-data-and-states.md) list; token never in cache payload, logs or errors |
| E2E | `tests/e2e/pr-conversation.spec.ts` (US1), `pr-files.spec.ts` (US2), `pr-panel.spec.ts` (US3), `pr-new-badge.spec.ts` (US4, `@stateful`), `pr-states.spec.ts` (US5, `@stateful`), `pr-hostile.spec.ts`, `inbox-back.spec.ts`; changed: `inbox.spec.ts`, `a11y.spec.ts`, `keyboard.spec.ts`, `responsive.spec.ts`, `inp.spec.ts`, `loopback.spec.ts`, `visual.spec.ts`, `helpers/views.ts` | Acceptance scenarios of each story, in both themes where the theme changes the screen |

`@stateful` specs call `resetStack()` in `beforeEach` and run in the single-worker pass of
`npm run test:e2e` (existing rule). The badge and state tests use `setFixtureVariant` and
`setFixtureMode`.

## Gates and scripts

- **Hallmark gate**: new `scripts/pr-pages.mjs` exports `PR_PAGES` (F1, F2, F3, F4, F5 and
  `/pr/x/y/z` for `invalid_address`); `scripts/sloplint-gate.mjs` renders them together with
  `PAGES` and `SETUP_PAGES`. `tests/unit/tooling.test.ts` checks the list against
  `tests/e2e/helpers/views.ts` as it does for the other lists. Zero FAIL; every REFLEX fixed or
  waived in writing with a reason.
- **Lighthouse CI**: `lighthouserc.json` adds F1, F2 and F6 (LCP < 2.5 s, CLS < 0.1, TBT < 200 ms).
- **Bundle**: `scripts/check-bundle.mjs` adds `micromark` and `mdast-util` (the Markdown packages'
  own code) to the forbidden list for client files; `tests/unit/check-bundle.test.ts` is updated.
- **Tokens and Hairline**: `check:tokens` runs over the new files; `check:hairline` expects no
  figure on any PR page.
- **Database**: `drizzle/0002_pr_detail.sql` generated by `drizzle-kit`; `scripts/db-check.ts` and
  its test expect the four new tables and two new columns.
- **Dependencies**: `react-markdown` and `remark-gfm` added with `npm install`; the shadcn
  `checkbox` component added with the shadcn CLI; `package-lock.json` is the only lockfile
  (`lockfile:check`).
- **Visual baselines** (`npm run test:visual:update`, light and dark where the theme changes the
  screen, at 375, 768 and 1280 px): `pr-conversation` (F1), `pr-files-unified` (F1),
  `pr-files-split` (F2, 768 and 1280 only; 375 shows the unified fallback), `pr-panel-open`
  (F1, 375 shows the opened `<details>`), `pr-notice-stored`, `pr-notice-partial`, `pr-error`
  (rate limited, no stored copy), `pr-not-tracked`, `pr-not-found`,
  `pr-invalid`, `pr-skeleton`, and the inbox `ready` baselines regenerated for the badge.
