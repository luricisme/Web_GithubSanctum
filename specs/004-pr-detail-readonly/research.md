# Research: PR Detail (Read-Only)

Every decision below resolves an open point in the Technical Context or a choice the spec left to
planning. No unresolved clarification remains. Statements about GitHub behaviour that could not be
proven offline are marked **verify**; each has a task in `tasks.md` and a step in
[quickstart.md](./quickstart.md), and each degrades to a safe answer if it turns out wrong.

## Baseline and probes

- 2026-12-11: this branch starts from `main` after Feature 003 (merged). No code of 004 exists yet.
- 2026-12-11 (T001): on this branch before any 004 code, `npm run typecheck`, `npm run lint` and
  `npm run test:unit` (39 files, 328 tests) are green. The development machine runs Node 24 while
  `.nvmrc` and `engines` pin Node 22, so `npm install` and `npx shadcn` need
  `--engine-strict=false` (or `npm_config_engine_strict=false`) there; CI uses Node 22 and is unaffected.
- **Probe 1 (read-only, public PR `cli/cli#15310`, with the developer's own `gh` sign-in)**: the
  `PrDetail` GraphQL document in [contracts/github-operations.md](./contracts/github-operations.md)
  was run as written and returned no `errors`: `timelineItems(itemTypes: [ISSUE_COMMENT,
  PULL_REQUEST_REVIEW, PULL_REQUEST_COMMIT])` gave 44 items of types `PullRequestReview` and
  `PullRequestCommit`; `reviewThreads` gave 5 threads with `path`, `line`, `originalLine`,
  `diffSide`, `isOutdated`, `isResolved`; `isCrossRepository` and `state: MERGED` were returned.
- **Probe 2 (same PR, REST)**: `GET /repos/{o}/{r}/pulls/{n}/files` returns `filename`, `status`,
  `additions`, `deletions`, `changes`, `sha` (the file's blob), `previous_filename` and `patch`;
  paging is by `page`, with a `Link` header `rel="next"`/`rel="last"`; the `core` rate-limit pool
  applies.
- **Probe 3 (search)**: adding `commits(last: 100)`, `comments(last: 100)` and `reviews(last: 100)`
  with only dates and logins to a two-result search was accepted and cost **1** rate-limit point
  (GitHub's `rateLimit { cost }`), so the extra data in the inbox fetch is cheap.
- No response from these probes is committed. Fixtures are written by hand in the recorded format
  (R11) so no real names or text land in the repository.

## R1. "New since I last opened": timestamps from the fetch, a baseline time per PR

- **Decision**: Each inbox fetch stores, per PR, three short lists of ISO times in a new
  `pull_requests.activity` column: times of **comments** (issue comments), **reviews** (submitted
  reviews, which also carry the line comments and inline replies) and **commits**, each only for
  items **not made by me**, newest 100 per kind. The baseline is one time per PR,
  `pr_open_state.opened_at`. The inbox badge counts the stored times later than `opened_at`, so it
  is computed from stored data (spec FR-019, SC-004), with no network.
- **Rationale**: Comparing counts between fetches (what 003's notification does) cannot exclude my
  own activity (spec FR-019 and US4 scenario 6) and cannot be tied to *when I looked*. Storing
  who-is-not-me times answers both with one comparison and a tiny amount of data (about 300
  timestamps per PR at worst). A commit counts as mine when its author or committer login is mine;
  a commit whose login GitHub cannot resolve (unlinked e-mail) counts as someone else's.
- **Limits, stated in the UI**: more than 100 new items of one kind show as "100+". Thread replies
  made through GitHub's web interface create a review, so they arrive as reviews; replies made by
  the API without a review are not counted as new (**verify**, quickstart B2; if wrong, the
  `PrDetail` timeline still shows them, only the inbox badge would miss them).
- **Alternatives**: (a) Store the ids of everything seen and diff them: rejected (per-item rows for
  every PR, much more data, same answer). (b) Compare counts: rejected (cannot ignore my own
  activity). (c) GitHub's own "unread" notifications API: rejected (needs the `notifications`
  scope, which the constitution does not allow, and is not tied to opening a PR in this app).
- **Consequence for 003**: the `InboxSearch` document gains the three connections and the mapper
  gains `activity`. 003's counts columns and its notification logic are untouched (FR-020).

## R2. Opening a PR is a user action; the baseline is what I was shown

- **Decision**: The detail page only **reads**. A small client component, mounted on the page,
  calls a server action `recordOpen({ nodeId, loadedAt })` once per mount. The action sets
  `opened_at = loadedAt` (the time the data on screen was fetched from GitHub, not "now"), and sets
  `marks_since` to the previous `opened_at` only when the previous opening is more than **30
  minutes** older than this one (a new visit); inside a visit `marks_since` stays, so a reload or a
  Refresh keeps the "New" markers (spec US4-5 and FR-019 now state this visit rule). The
  first opening sets `opened_at` and leaves `marks_since` empty, so nothing is marked and the inbox
  shows no badge before it (spec US4 scenario 3). A **stored copy** (GitHub unreachable) never
  calls `recordOpen`: reading old data must not clear the badge for things I have not seen (spec
  US5-2 and FR-018).
- **Why a server action and not a write during render**: a render can be triggered by a prefetch,
  a second tab or a crawler, none of which is "me opening the PR". The inbox link uses
  `prefetch={false}`, and the write happens only when the page really mounted in a browser.
  Using `loadedAt` means an item that arrives between the render and the action is still new.
- **Alternatives**: write in the loader: rejected (prefetch, double render). A per-click action
  from the inbox row: rejected (misses direct addresses and history navigation, spec FR-002).

## R3. Load live on open, stream the body, keep one stored copy

- **Decision**: The page is a server component. It first reads the stored inbox row (database only)
  and renders the header and the tab shell at once; the body (timeline, files, threads) is in a
  `<Suspense>` boundary that awaits the live load from GitHub, with a skeleton that reserves the
  space (no layout shift). The largest element (the title) is in the first HTML, so the
  performance budget does not depend on GitHub's speed. A PR with no stored row has no header to
  show, so the whole page waits for the live load. 003 found that streaming a shell first made the
  LCP wait for the swap (the LCP element was inside the swapped content); here the LCP element is
  the title in the header, so the task list verifies it: view-source of F1 contains the title and
  Lighthouse names it as the LCP element (T046, T102).
- **Stored copy**: after a successful live load of a PR that is **open and in my fetched lists**,
  the validated result is upserted into `pr_detail_cache` (one row per PR). When the live load
  fails with `network`, `rate_limited`, `github_unavailable` or `unknown` and a row exists, the page
  shows that copy with its load time and the "may be out of date" notice (spec US5 scenarios
  2 and 4). Other failures (`token_rejected`, not found) never show a copy.
- **Size**: a result above 8 MB (`pg` jsonb is fine far beyond that, but the page would not be
  usable) is stored **without patches**: those files then say "diff not stored, open on GitHub"
  offline.
- **Alternatives**: prefetch details in the daily fetch for every PR: rejected (hundreds of PRs
  times many calls, and an inbox fetch must stay under 30 s, 003 SC-002). Cache only, no live load:
  rejected (stale threads, defeats "stays honest about staleness").

## R4. GitHub reads: one GraphQL document, then REST for files

- **Decision**: Operation `PrDetail` (GraphQL) returns the header, the first 100 timeline items and
  the first 100 review threads (each with up to 50 comments) in one request together with
  `viewer { login }`. Follow-up pages use `PrTimeline` and `PrReviewThreads`. The changed files
  come from `GET /repos/{owner}/{repo}/pulls/{number}/files?per_page=100&page=N`, because it is
  the source of each file's `patch` and blob `sha`. Caps: 1,000 timeline items (10 pages), 500
  threads (5 pages), 50 comments per thread, 3,000 files (GitHub's own REST limit). Hitting a cap
  sets a `truncated` flag that the UI turns into "showing part of this PR, open on GitHub for the
  rest" (spec US5 scenario 8, FR-009). Files and GraphQL are requested in parallel.
- **Timeline source**: `timelineItems` filtered to the three types gives one time-ordered list, so
  no merge-sort of three connections is needed. Review `state` `PENDING` (only mine can be visible)
  is dropped; `DISMISSED` is shown as "Dismissed".
- **Not found**: GitHub answers `repository.pullRequest: null` with a `NOT_FOUND` error for both a
  deleted PR and one the token cannot read, so the message cannot say which (spec US5-6 reworded).
- **Alternatives**: REST for everything (comments, reviews, commits, threads): rejected (no thread
  state or resolved flag in REST, and many more requests). GraphQL `files`: rejected (no `patch`).

## R5. Diffs: our own small parser, native disclosure for collapse

- **Decision**: A pure function turns a file's `patch` into hunks of lines with old and new line
  numbers; a second pairs removed and added lines for the split layout. Threads attach to a line by
  `(path, diffSide, line)`: `RIGHT` uses new line numbers, `LEFT` old ones; the box goes under the
  **last** line of a range. A thread with no current line (`isOutdated`) goes at the end of its
  file with `Outdated` and its `diffHunk` (the code it was written against). A thread whose path is
  not among the files (beyond the 3,000 cap, or a file removed from the PR) is listed in a final
  group "Threads on files not in this diff" and in the panel.
- **Collapse and size**: each file is a native `<details>` element. It starts **closed** when it
  has more than 400 changed lines, and every file after the first 1,500 rendered diff lines starts
  closed too; closed content is not laid out, so a 300-file PR keeps the page responsive
  (spec FR-013, SC-001). All diffs are in the server-rendered payload; no per-file request.
- **Layouts**: unified and split render the same lines; the choice is `settings.diff_layout`.
- **Alternatives**: a diff library (`react-diff-view`, `diff2html`): rejected (a UI dependency
  against constitution II for a 150-line parser, and none supports our thread anchoring unchanged).
  Virtual scrolling: rejected for now (adds client JavaScript; revisit only if SC-001 fails).

## R6. Safe formatted text without trusting HTML

- **Decision**: Descriptions, comments and review summaries are GitHub-flavoured Markdown. They are
  rendered **on the server** with `react-markdown` 10 and `remark-gfm` 4 (two new dependencies;
  neither is a UI or styling library, so constitution II is not affected). React elements are built
  from the parsed tree; raw HTML in the text is **dropped** (`skipHtml`), URLs are filtered to
  `http`, `https` and `mailto`, links open in a new tab with `rel="noopener noreferrer nofollow"`,
  and `img` is replaced by a link "Image: <alt>" to the address, so nothing is loaded without a
  click (spec FR-007, edge case on images; private-repo images need credentials that must never
  reach the browser). Every element gets the app's own classes; nothing from the text can set a
  class, style or id.
- **Suggestions**: a fenced block whose language is `suggestion` is rendered as "Suggested change":
  the original line(s) from the thread's `diffHunk` as removals and the block as additions, with no
  apply control (spec FR-008). When the original lines cannot be derived, only the additions show.
- **Not shipped to the browser**: the Markdown packages are imported only by server components.
  `check:bundle` gains `react-markdown` and `remark-gfm` to its forbidden list for client files.
- **Alternatives**: GitHub's `bodyHTML` plus a sanitiser (`sanitize-html`/DOMPurify): rejected
  (injecting HTML is the thing to avoid; a sanitiser is a second dependency and its config is the
  attack surface). A hand-written Markdown subset: rejected (tables, task lists and nested lists
  are the usual bypass and bug sources).

## R7. Viewed marks follow the file's content, done marks follow the item

- **Decision**: A viewed mark stores `(node_id, path, content_sha)` where `content_sha` is the
  REST file `sha`. On each load, marks whose `sha` differs from the file's current one are deleted;
  a path that is no longer in the PR is deleted too (spec FR-010, US2-3). A done mark stores
  `(node_id, item_id)` with the GraphQL id of the comment or review; it is kept while the item
  exists and removed with the PR. A done mark on an item that GitHub deleted is removed at the
  next load.
- **Why the blob `sha`**: it changes exactly when that file's content at the PR head changes, with
  no need to hash patches. A rebase that does not touch a file's content keeps its mark.
- **Actions**: `setViewed` and `setDone` are server actions validating `nodeId` against the stored
  PR rows (a PR that is not stored cannot hold marks), the path against the cached file list, and
  the item id against the cached timeline.

## R8. One page, one client frame

- **Decision**: One route, `/pr/[owner]/[repo]/[number]`, renders **both** views and the panel in
  one payload; a client component `PrFrame` shows one view at a time (tab state mirrored into
  `?tab=files|conversation` with `history.replaceState`), keeps each view mounted so its scroll
  position survives a switch (spec FR-003), owns the panel filter, and implements "jump": switch to
  the tab that holds the target, open the file's `<details>`, scroll, move focus to the target and
  mark it current. The panel sits to the right from 1024 px and above the content as a
  `<details>` below that, so there is no horizontal page scroll at 375 px.
- **Why not two routes**: switching would reload from GitHub each time (a second live load) and
  lose the other view's position.
- **Rapid switching and two tabs** (spec edge cases): the page holds no client-side fetch, so there
  is no response that could arrive late and replace a newer view: a navigation to another PR
  discards the superseded server render (Next.js behaviour), and the e2e test of US5 checks it. Two
  tabs read and write the same database rows, so they show the same marks after a reload.
- **Accessibility**: tabs follow the existing Radix `tabs` component; jump targets are focusable
  (`tabindex="-1"`) and announced with their state; the "New" marker is text, never color alone.

## R9. When stored detail data is deleted

- **Decision**: Data of a PR (`pr_detail_cache`, `pr_open_state`, `pr_viewed_files`,
  `pr_done_items`) is deleted (a) inside the fetch transaction that replaces the inbox, for every
  `node_id` not in the new lists, **only when that run is `success`** (a `partial` run may miss
  PRs it could not read, and a failed run changes nothing), and (b) at once, by the loader, when a
  live load reports state `MERGED` or `CLOSED` for a PR (spec FR-021, edge case "merged while I
  read"). The diff layout setting is not tied to a PR and stays.
- **Consequence**: a PR that leaves my lists while still open (my review request was removed) is
  deleted at the next successful fetch; its address still opens live, unstored.

## R10. Error vocabulary

- **Decision**: One addition to the closed error set: the code `pr_not_found`, used by the GitHub
  module (`GithubError`) and by the UI alike ("This pull request cannot be found, or your token
  cannot read it." Next: "Check the address, or open the PR on GitHub."). The page also uses `rate_limited`, `network`,
  `github_unavailable`, `token_rejected`, `not_connected`, `database_unavailable` and `unknown` with
  their existing copy. "Merged or closed" is **not an error**: it is the result kind `not_tracked`
  with its own copy ([contracts/pr-detail-data-and-states.md](./contracts/pr-detail-data-and-states.md)).

## R11. Fixtures and the fixture stack

- **Decision**: Hand-written fixtures in the recorded format, named by operation and variables, for
  three PRs of the 002 sample set: (1) a PR of mine with threads in every state, general comments,
  a commit and a review; (2) a PR awaiting my review with a renamed, a binary, an empty and a
  too-large-for-GitHub file and 120 changed files (collapse and size); (3) a PR whose text is
  hostile (markup, script-like attributes, control characters, an image, a `javascript:` link, a
  look-alike path). Two more answer `state: MERGED` and `pullRequest: null`.
- **Variants**: a fixture file may carry `"variant": "later"`. The control endpoint gains
  `POST /__control {"variant":"later"}`; while it is set, a `later` fixture wins over the plain one
  for the same request. This gives the badge tests a second round (an extra comment, review and
  commit) without a second stack. `POST /__reset` returns to the plain variant.
- **Read-only proof**: the fixture server already refuses non-reads and logs every request; the new
  e2e tests assert the log has no write and no request outside the recorded operations (SC-005).

## R12. PRs that are not stored

- **Decision**: A PR that is open but not in my fetched lists opens live (R3) and is never stored,
  so the loader returns `tracked: false`; viewed and done marks, the stored copy and the open
  baseline do not apply, and the controls are replaced by one line: "This pull request is not in
  your inbox, so marks are not saved." (spec FR-002 wording added during planning).

## R13. Performance and bundle

- **Decision**: Lighthouse CI adds the three fixture PR pages. Budgets are the constitution's.
  Server-rendered Markdown and diffs add no client JavaScript; the client code is `PrFrame`,
  `ThreadPanel`, the three small toggles and the open tracker. `check:bundle` keeps `@octokit`,
  `GITHUB_TOKEN`, server paths and now the Markdown packages out of client files.
- **verify**: the 300-file fixture (SC-001, 5 s) on the CI runner; if it is slower than 5 s the
  first fallback is rendering diffs of closed files lazily from the stored copy through a route
  handler, not virtual scrolling.
- **Result (T097, 2026-12-12)**: on the fixture stack (production build, Windows, local fixture
  GitHub) F6 (300 files) shows a usable file list in about 3.5 s (three runs: 3.6, 3.5, 3.6 s, from
  navigation start to the "Changed files" list visible). That is under the 5 s target, so the
  fallback is **not** applied. The e2e test pr-states.spec.ts guards the 5 s limit.
- **Lighthouse (T102, 2026-12-12)**: F1 and F2 meet the budgets (3 runs each, median): LCP about
  0.76 s, CLS 0, TBT 111 ms on F1 (21 to 116 ms) and 69 ms on F2 (65 to 110 ms). Lighthouse names the
  title in the header (`main > header > h1`) as the LCP element on F1.
- **F6 is an exception to the Lighthouse budgets**: with 300 files and large patches the page has
  LCP about 2.2 s and CLS 0 but TBT about 960 ms (695 to 1,019 ms), against 200 ms. The 311 KB
  document and its payload carry the diff of every file, closed or not, and all of it is parsed and
  hydrated (main-thread time: script evaluation 962 ms, HTML and CSS 474 ms). F6 is therefore **not**
  in lighthouserc.json. The page is usable within the 5 s target above. If this proves a problem in
  real use, the way to fix it is to send the diff of a closed file only when it is opened (the
  first fallback above, which needs a short-lived copy for a PR that is not in the inbox).
## R14. Items to verify with a real token (recorded in quickstart B)

1. Replies to a review thread made on github.com arrive as `PullRequestReview` items (R1).
2. A commit whose author e-mail is not linked to a GitHub account has `author.user == null` and is
   counted as someone else's.
3. A review dismissed by someone else keeps `state: DISMISSED` and shows as "Dismissed".
4. `isCrossRepository` is true for a fork PR and the detail reads it normally (no fork logic here).
5. A PR hidden by the repository scope but in my fetched lists is stored and its marks persist.

## R15. Design audit outcome (task T103, 2026-12-12)

- **Gate:** `npm run sloplint` renders every PR page and the inbox: 0 FAIL, 0 REFLEX, 0 WAIVED on all
  pages. Look at the committed screenshots: Conversation (1280) and Files changed (375).
- **Thread-state colours:** the reuse of `label-changed` (Unresolved), `ci-none` (Resolved) and
  `ci-pending` (Outdated) **stands**. The word and the icon carry the meaning, `check:contrast`
  passes every pair in both themes, and the 003 `FetchNotice` already reuses roles the same way. No
  token change and no design spec opened. The `New` marker and the inbox `new:` badge use `label-new`,
  the role design.md defines for them, so they are no reuse. Recorded in the comments of
  `ThreadState.tsx`, `NewMarker.tsx` and `StatusBadges.tsx` (`NewBadge`).
- **Found by looking at the 375 px Files screenshot:** the file path in each file header was
  squeezed to one character wide and stacked letter by letter (`flex-1 min-w-0` has no width to wrap
  at beside the 176 px reserved for the Viewed checkbox). Fixed with `grow basis-40` in
  `FileSection.tsx`; baselines regenerated.
- **Kept WARNs (no gate requires a fix):** F19, four font weights on the Files tab (400, 500, 700 from
  `font-bold` on file names and headings, 800 from the display token); `font-bold` is the 003 inbox
  convention too. F25, the Threads and comments panel is a closed disclosure on a phone, so its words are not
  shown at 375 px; they are one tap away and the page says how many unresolved threads there are.

## Next.js notes (read from `node_modules/next/dist/docs`, task T004)

- `PageProps<'/pr/[owner]/[repo]/[number]'>` is a globally available helper (after `next typegen`)
  giving typed `params` and `searchParams`, both promises to await; no import is needed.
- `await connection()` makes rendering wait for a real request, so the clock and database are read
  at request time, as `src/app/page.tsx` already does.
- A file with a top-level `"use server"` may export **only async functions** at runtime (type
  exports are erased and allowed), so `src/app/pr/actions.ts` exports no constants or schemas; its
  Zod schemas and result types live in `src/lib/pr/`.
- `<Link prefetch={false}>` turns prefetching off; prefetching is only enabled in production, so the
  "a prefetch writes nothing" rule is verified against `next start`, not `next dev`.
- `router.refresh()` re-fetches data and re-renders Server Components while keeping client state
  and scroll position; it does not invalidate server-side caches, and the page uses none, so Refresh
  reaches GitHub again.

## R15. Syntax colouring of the diff (2027-01-02, FR-031)

- **Decision**: `DiffTable` (server) tokenizes with `lowlight` (highlight.js grammars: the common set
  plus Groovy) and adds `[category, text]` pairs to each diff line; `DiffRows` renders them as spans
  with token classes. The old and new side of each hunk are tokenized apart, so a removed line cannot
  open a string that colours the added ones. No grammar or library reaches the browser.
- **Limits**: a hunk is all that is known, so one starting inside a multi-line comment or string can be
  miscoloured; a patch over 100,000 characters stays plain. On a PR of more
  than 50 files only the files that start open are coloured: colouring all 300 files of F6 took its page from
  11.0 to 13.9 MB and from 147,000 to 252,000 nodes, and broke the 5 s and INP budgets in CI.
- **Rejected**: Shiki (async, heavy), a highlight.js CSS theme (hardcoded colours).
