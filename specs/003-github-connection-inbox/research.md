# Research: GitHub Connection and PR Inbox

Every decision below resolves an open point in the Technical Context or a choice the spec left to
planning. No unresolved clarification remains. Statements about GitHub or Windows behaviour that
could not be proven offline are marked **verify**; each has a task in `tasks.md` and a step in
[quickstart.md](./quickstart.md), and each degrades to a safe answer if it turns out wrong.

## Baseline

2026-12-10: on this branch, `npm run typecheck`, `npm run lint` and `npm run test:unit` (13 files, 70 tests) are green before any 003 code. The development machine runs Node 24 while `.nvmrc` and `engines` pin Node 22 with `engine-strict=true`, so `npm install` needs `--engine-strict=false` there (CI uses Node 22 and is unaffected); `npm run <script>` works.

## R1. Fetch everything, filter when showing

- **Decision**: Every fetch asks GitHub for four searches with no repository qualifiers: PRs I
  authored, PRs where my review (or my team's) is requested, PRs assigned to me (not authored by me), and PRs I reviewed. The hidden list,
  the selected list, the scope mode and "keep reviewed PRs with new changes" are applied when the
  inbox is read and when notification counts are made.
- **Rationale**: GitHub issue and PR search takes a query of at most 256 characters with at most
  five `AND`/`OR`/`NOT` operators, so a user who hides 30 repositories or selects 10 organisations
  cannot be expressed as `-repo:`/`repo:`/`org:` qualifiers. Filtering locally has no such limit,
  makes every setting change instant (spec FR-016, User Story 2 scenario 5) and keeps one code
  path for both scope modes. Cost: a few more PRs are fetched than shown, bounded by "PRs involving
  me".
- **Alternatives**: (a) Build qualifiers and chunk them into several queries: rejected (more
  requests, more code, still fragile as lists grow). (b) Fetch only what is in scope and refetch on
  every change: rejected (the user waits after each setting change).
- **Consequence**: `docs/product.md` D17 says the scope "maps to GitHub search qualifiers". The
  behaviour in D17 is unchanged; a note is added to D17 that the mapping is done locally.

## R2. Where the scheduler runs, and how it copes with sleep

- **Decision**: The scheduler is started from `src/instrumentation.ts` (`register()`, Node runtime
  only, skipped during `next build` and when `SANCTUM_BACKGROUND=off`). It does not set one timer
  for 06:00. It runs a 60-second heartbeat that reads the stored fetch time and asks a pure
  function whether a fetch is due: the most recent scheduled instant at or before now is later than
  the last successful fetch **and** no run is recorded for that instant. The instant is stored on
  the run (`scheduled_for`), so a restart never repeats an attempt and a failed attempt is not
  retried in a loop (spec FR-019, FR-026).
- **Rationale**: One long `setTimeout` can fire late or early after the machine sleeps or the clock
  changes. A heartbeat compares wall-clock time every minute, so a wake-up at 08:30 fetches within a
  minute (spec SC-003). Wall-clock instants are built from local date parts, so a daylight-saving
  change still gives one fetch per local day. A catch-up after several missed days produces one run
  (the most recent instant only).
- **Single owner**: the first process takes a session-level PostgreSQL advisory lock on a held
  connection. A second copy (for example `next dev` next to the background app) serves pages but does
  not schedule. A unique partial index on `fetch_runs` (one `running` row) makes "one fetch at a
  time" true across the scheduler, Refresh and any second process (FR-012).
- **Alternatives**: `node-cron` or `croner`: rejected (a dependency for what is one pure function,
  and still timer-based). Windows Task Scheduler for the 06:00 trigger: rejected (a second source of
  truth for the fetch time, and it cannot reach the in-process fetch without an HTTP call).

## R3. Starting the app and database at Windows sign-in

- **Decision**: The setting is the presence of one per-user registry value,
  `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\GithubSanctum`, whose data is
  `powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "<repo>\scripts\windows\start-background.ps1"`.
  `reg.exe` adds, removes and queries it (argument arrays). The Schedule toggles and
  `npm run service:install | service:uninstall | service:status` share the same module. The script:
  (1) exits if `127.0.0.1:3000` already answers (single copy), (2) `podman machine start` (ignoring
  "already running"), (3) `podman compose up -d`, (4) waits up to 90 s for the database port,
  (5) applies migrations, (6) builds only if `.next/BUILD_ID` is missing, (7) runs `npm run start`,
  (8) with `-OpenBrowser` opens the inbox once in the default browser.
  The optional "open inbox in the browser at sign-in" setting (default off) is carried by the registry
  command itself (a second command variant ending in `-OpenBrowser`), so the script never needs the database.
  Output goes to `%LOCALAPPDATA%\GithubSanctum\logs\background.log` (never environment values).
- **Rationale**: The per-user `Run` key needs no administrator rights and no installer, starts
  after the user signs in (which is when Podman's user session exists), and is reversible by the
  same toggle. Podman on Windows runs inside a machine that must be started first; the compose file's
  `restart: unless-stopped` alone does not start the machine.
- **Default on (spec)**: The first time the app runs with no stored Schedule setting, it records
  "start at sign-in = on" and registers the value; the Schedule section says so and offers the
  toggle. Nothing is registered by tests (`SANCTUM_BACKGROUND=off`) or on non-Windows systems.
- **Alternatives**: Task Scheduler "at log on" (creating it for the current user generally needs
  elevation; **verify**, but not needed for this design). A shortcut in the Startup folder (needs COM
  or a helper to create). A Windows service via NSSM (extra installer, runs outside the user
  session where Podman lives).
- **Verify**: quoting of the `/d` value through `execFile("reg", [...])` (embedded quotes), and
  that `podman machine start` plus `compose up -d` bring the database up from a cold sign-in. The
  quickstart has a sign-out/sign-in check on a real Windows machine.

## R4. Windows notification without a new dependency

- **Decision**: `notifier.ts` runs `powershell.exe -NoProfile -NonInteractive -EncodedCommand
  <base64>` (argument array, 10 s timeout) that shows a toast through the Windows runtime API
  (`ToastNotificationManager`) with the PowerShell application id. The toast XML has
  `activationType="protocol"` and `launch="<SANCTUM_URL>/"`, so clicking it opens the inbox in the
  default browser. The text contains integers only: for example "2 review requests, 3 new comments
  on your PRs, 1 new review". If the toast cannot be shown the failure is stored on the run and
  nothing else happens.
- **Rationale**: Counts-only text means there is nothing untrusted to escape, and no dependency
  with a bundled native binary. Protocol activation reuses the browser the user already has; the app
  does not need a window of its own.
- **Alternatives**: `node-notifier` (SnoreToast binary, extra supply-chain surface). The
  `BurntToast` PowerShell module (must be installed). Rejected for the same reason: more to maintain
  than ~30 lines.
- **Verify**: the toast appears and a click opens `/` on the target machine (Windows 11, notifications
  allowed for the PowerShell app id). If the OS suppresses it, the Schedule section's last-run line
  says the notification could not be shown.

## R5. What is asked of GitHub

- **Decision**: One GraphQL document, `InboxSearch`, used with four search strings, 50 PRs per
  page, cursor paging until `hasNextPage` is false. Search strings use the viewer's login (from
  `GET /user`), not `@me`, so the same code runs against fixtures:
  `is:pr is:open author:<login>`, `is:pr is:open review-requested:<login>`,
  `is:pr is:open assignee:<login> -author:<login>` (added 2026-12-15, D21; merged with the requested
  list and stored with reason `requested`), `is:pr is:open reviewed-by:<login> -author:<login>`. Fields per PR: node id, number, title, URL,
  `isDraft`, `updatedAt`, repository `nameWithOwner`, author login, base and head ref names,
  `changedFiles`, `additions`, `deletions`, `reviewDecision`, `latestOpinionatedReviews`, last
  commit's `oid` and `statusCheckRollup.state`, `viewerLatestReview` (commit oid), `reviewThreads`
  (`totalCount`, `isResolved` for the first 100), `totalCommentsCount`, `reviews.totalCount`.
  Mapping rules:
  - **CI**: `SUCCESS` → passing; `FAILURE`/`ERROR` → failing; `PENDING`/`EXPECTED` → pending; no
    rollup → none.
  - **Review state**: `reviewDecision` when set (`APPROVED` → approved, `CHANGES_REQUESTED` →
    changes requested, `REVIEW_REQUIRED` → pending); when null, derived from the latest opinionated
    reviews (any `CHANGES_REQUESTED` → changes requested, else any `APPROVED` → approved, else pending).
  - **Unresolved threads**: unresolved among the first 100; a PR with more than 100 threads gets
    follow-up pages (rare, bounded loop of 10).
  - **New changes since my review**: in the "reviewed-by" search and not also requested again, my
    latest review's commit `oid` differs from the PR head `oid`.
  - `review-requested:<login>` also matches PRs where a team I belong to is requested (GitHub
    documents `user-review-requested` for direct requests only). **Verify** with a recorded fixture.
- **Repositories**: REST `GET /user/repos?per_page=100&affiliation=owner,collaborator,organization_member`
  by `page` number until a page has fewer than 100 items (no `Link`-header following, which would
  point at api.github.com even when a fixture server is the base); owner and name only (no secrets, no descriptions). Repositories of organisations
  that require SAML authorisation are omitted by GitHub; the response header `x-github-sso:
  partial-results; organizations=<ids>` is parsed and shown on Connections.
- **Limits**: search returns at most 1,000 results per query; hitting it marks the run partial with a
  plain message. GraphQL partial errors (`errors` with `data`) store what arrived and mark the run
  partial with the organisations from the SSO header (spec edge case "one repository fails").
- **Alternatives**: REST search plus one request per PR for CI, threads and reviews (hundreds of
  requests, rate-limit risk). Rejected.

## R6. Connection checks (read-only)

- **GitHub**: `GET /user` with the token. 200 gives login and the `x-oauth-scopes` header; 401 means
  rejected. A token starting `github_pat_` is reported as "fine-grained tokens are not supported;
  create a classic token" (it has no scopes header). Scopes are compared with `{repo, read:org}`:
  missing ones are named, extra ones flagged as more access than needed (spec US5-1). A token is
  never echoed.
- **Git**: no write, no prompt. (1) `git --version`; (2) `gh auth status` exit code (signed in or
  not) and `git config --get-all credential.helper` / `credential.https://github.com.helper` contains
  `gh auth git-credential`; (3) if the inbox has a repository, `git ls-remote --exit-code --heads
  <https url> HEAD` with `GIT_TERMINAL_PROMPT=0`, 10 s timeout, to prove read access. Push access
  cannot be proven without pushing, so the text says it is verified when first used (spec FR-004,
  amended).
- **Copilot CLI**: `copilot --version` (installed and version; seen locally as "GitHub Copilot CLI
  1.0.121"). Signed-in account: the CLI's own `~/.copilot/config.json` (JSON with `//` comment lines)
  contains `loggedInUsers[].login` and `host`; only those two fields are read, comments are stripped
  before parsing, nothing else is touched, and the keyring token is never read. If the file or the
  fields are absent the status is "installed, sign-in not verified" (neutral), never "signed in".
  **Verify** on a second machine and after a CLI update.
- **Alternatives**: running `copilot` with a prompt to test sign-in: rejected (an AI run; spec
  Safety). `gh copilot`: the older extension, not the CLI this product targets.

## R7. Octokit on top of the existing transport

- **Decision**: `src/server/github/client.ts` creates an `Octokit` from `@octokit/core` with
  `auth: token`, `baseUrl`, and `request.fetch` set to an adapter. The
  adapter parses Octokit's absolute URL, requires its origin to equal the configured base, and calls
  `githubFetch(pathname + search, init, { baseUrl })`. So `githubFetch` remains the only door (XIV)
  and its "path only" rule still holds. No throttling or retry plugin.
- **Base URL override**: `GITHUB_API_BASE_URL` is honoured only when it is an `http://127.0.0.1:<port>`
  or `http://localhost:<port>` URL (Zod), for the fixture stack. Any other value is ignored with a
  one-line server log. This stops a misconfigured variable from sending the token to another host.
- **Errors**: Octokit's `RequestError` (status, headers) is mapped to the closed set in
  [contracts/github-operations.md](./contracts/github-operations.md); the original message, URL and
  headers are dropped.
- **Alternatives**: the `octokit` all-in-one package (pulls throttling, retry, app auth that are not
  wanted; and would import more than needed, Principle VII). The pagination plugin: rejected, it follows
  `Link` headers whose absolute URLs the same-origin adapter would refuse (and which point at
  api.github.com even for a fixture server), while paging by number is a few lines. Octokit reports a
  request that never completed as status 500 with no `response`; the error mapper treats that as `network`.

## R8. The token never leaves the server process, even by accident

- **Decision**: `getGithubToken()` reads `GITHUB_TOKEN` (after `process.loadEnvFile()`, as `getEnv`
  does), trims it, and returns `undefined` when empty. It is imported only by `src/server/github/client.ts`
  (`getConfiguredClient`), which the fetch pipeline and the GitHub connection check call. Because `loadEnvFile` puts the value in `process.env`, every child
  process would inherit it, and `gh` itself reads `GITHUB_TOKEN` in preference to its keyring sign-in.
  `runCommand` therefore builds the child environment from `process.env` **minus** `GITHUB_TOKEN`,
  `GH_TOKEN` and `GITHUB_ENTERPRISE_TOKEN`, and a unit test asserts it (constitution XIII: the app
  never passes a token to the CLIs).
- **Rationale**: This is the one place an honest implementation could leak the token to `gh`, `git`
  or `copilot` without any line of code mentioning it. Making it explicit and tested closes it.
- **Logs and errors**: server logs go through `logSafe()` that redacts anything matching
  `gh[pousr]_[A-Za-z0-9]{20,}`, `github_pat_[A-Za-z0-9_]{20,}` and `Bearer\s+\S+`; the UI only ever
  shows the fixed texts from the error set.

## R9. Loopback only

- **Decision**: `"start": "next start -H 127.0.0.1"` (Next's default is `0.0.0.0`, which exposes the
  app, and its token-backed fetch, to the local network). `src/proxy.ts` rejects (421) any request
  whose `Host` header is not `127.0.0.1:<port>` or `localhost:<port>`, with a matcher excluding
  static assets. Server actions keep Next's built-in `Origin`/`Host` comparison.
- **Rationale**: Origin-vs-Host checks alone do not stop DNS rebinding: a hostile site whose name
  resolves to 127.0.0.1 sends matching `Origin` and `Host`. The `Host` allowlist does. The compose
  file already publishes the database on `127.0.0.1` only.
- **Alternatives**: a per-session secret or a login: rejected (a single-user local app; XIII).

## R10. The home page reads the store on the server

- **Decision**: `app/page.tsx` stays a blocking server component (`instant = false`, LCP reasoning
  from 002). It calls `loadInboxView()` which reads settings, runs, repositories and PRs, applies
  scope, builds row view models with server-side relative and exact times from `now()`
  (`SANCTUM_FIXED_NOW` is honoured only in fixture mode), and returns a serializable `InboxView`
  ([contracts/inbox-data-and-states.md](./contracts/inbox-data-and-states.md)). The existing client
  `InboxScreen` keeps tabs, search, sort and repository filter on that array. A missing `.env` or an
  unreachable database becomes the `service-down` view, never an exception.
- **Rationale**: SC-001 needs a no-network, sub-second open. Computing times on the server avoids
  hydration mismatches and makes baselines stable. The state addresses from 002 keep working
  (`?state=` still forces a state, now including `service-down`).
- **Alternatives**: a client component fetching `/api/inbox`: rejected (blank first paint, extra
  round trip, worse LCP). Streaming a loading shell: rejected in 002 for the same LCP reason.

## R11. Refresh protocol

- **Decision**: The Refresh button calls a server action `startRefresh()` and does not wait for the
  fetch. The action starts the run in the background inside the app process (the process outlives the
  request) and returns `{ started | already_running | rate_limited(until) | not_connected }`. The
  button then polls `GET /api/fetch/status` (about every 1.5 s, stopping when `running` is false) and
  calls `router.refresh()` when the run ends. Both the button and a `role="status"` line show
  "Fetching…" and "Updated". A rate-limited response disables the button until `retryAt`.
- **Rationale**: A fetch can take up to 30 s (SC-002); holding a request open that long is fragile
  and blocks the action queue. Polling a read-only route is simple and testable.
- **Alternatives**: awaiting the fetch in the action (a long request; spinner state lives in React
  transitions). Server-sent events (more moving parts for one button).

## R12. How tests get GitHub, a database and a clock

- **Decision**: `tests/support/github-fixture-server.ts` is a small `node:http` server that answers
  the same recorded fixtures as the unit tests, matching REST fixtures by method and path and GraphQL
  fixtures by `operationName`. It has a control endpoint (`POST /__control`, `{ mode }`) to switch
  between `ok`, `unauthorized`, `missing_scope`, `extra_scope`, `sso_partial`, `rate_limited` and
  `server_error`, and `POST /__reset` to reseed. `scripts/fixture-stack.ts` starts it, migrates the
  database, seeds by running the **real** fetch code against it, then starts `next start -H 127.0.0.1`
  with `GITHUB_TOKEN=fixture-token` (a placeholder, not a secret), `GITHUB_API_BASE_URL` pointing at the
  fixture server, `SANCTUM_BACKGROUND=off` and `SANCTUM_FIXED_NOW`. The seed data is built from the
  002 sample set (`seed-from-sample.ts`), so every CI, review, label and size case stays covered and
  the `ready` visual baselines keep the same shape.
- **Fixture format changes** (001 contract): `request.operation` is allowed for GraphQL;
  `x-github-sso` is allowed in recorded headers (it carries organisation ids, which are replaced by
  neutral ones when recording); the "no fixture" message names the operation.
- **Tool results**: `ToolRunner` is an interface; production uses `execFile`. In fixture mode it reads
  canned results from the JSON file named by `SANCTUM_FIXTURE_TOOLS` so Connections e2e can show
  installed, missing and failing states without real `gh`, `git` or `copilot`.
- **Parallel safety**: tests that change shared state (settings, runs) are in one Playwright
  project that depends on the read-only width projects and calls `POST /__reset` in `beforeEach`.
- **Alternatives**: MSW inside the Next process (cannot intercept another process cleanly);
  a real GitHub account in CI (violates XIV and needs a secret).

## R13. Repos folder check

- **Decision**: Exists and is a directory (`fs.stat`); writable by creating and deleting a uniquely
  named probe file (`.sanctum-probe-<random>`, `wx` flag) because `fs.access(W_OK)` on Windows ignores
  access lists. Existing clones are found without running git: scan the folder's children and
  grandchildren (at most 500 directories, no symlink following), read `.git/config`, take the
  `[remote "origin"] url`, normalise `https://github.com/o/r(.git)` and `git@github.com:o/r(.git)` to
  `owner/name` (case-insensitive) and match it to inbox repositories. A `.git` that is a file
  (worktree or submodule) is skipped. Only the folder path comes from the user and it is validated as an
  absolute path without control characters; it is never passed to a shell.
- **Alternatives**: `git -C <dir> remote get-url origin` per directory (hundreds of processes).
  Rejected for speed. Not probing for writability: rejected (would report a read-only folder as fine).

## R14. Failure vocabulary

- **Decision**: A closed set of codes shared by the fetch run, the Connections cards and the inbox
  notice: `not_connected`, `token_rejected`, `missing_scope`, `fine_grained_token`, `sso_required`,
  `rate_limited` (with `retryAt`), `network`, `github_unavailable`, `partial`, `result_cap`,
  `database_unavailable`, `unknown`. Each code has one fixed sentence and one next step in
  `src/lib/inbox/messages.ts`, used by both server and client. Nothing from the underlying error
  except the code and `retryAt` is stored or shown (spec SC-006).
- **Rationale**: Plain-words text, testable once, and no path for tokens, URLs or stack traces to
  reach a person.

## R15. Migrations and local upgrade

- **Decision**: One migration `0001_inbox` through `drizzle-kit generate`; the documented schema is
  `data-model.md`. `start-background.ps1` runs `npm run db:migrate` before `next start`, so pulling new
  code and signing in again upgrades the schema. The e2e stack applies the same migrations through
  Drizzle's programmatic migrator. The existing `migrations.test.ts` integration test is extended to
  assert the new tables and that a second run changes nothing.

## T061 Hallmark audit of the inbox (2026-12-12, report only)

`sloplint --render --scope app` on the fixture stack: 0 FAIL, 0 REFLEX, 0 WARN on all 11 inbox views (`/`, the seven `?state=` views and the three `?notice=` views). Read from the 1440 and 375 screenshots of `/`:

- **Works:** a dense, scannable list; state is shown by icon and word as well as colour; the title truncates with an ellipsis instead of wrapping; mono is the material of a code workbench, so it is not a tell.
- **Defect (open):** the Repository and Sort selects clip their value ("All repositorie", "Newest updatec") at 1440 and at 375. Needs a wider control or a shorter label; not fixed here because the audit changes no files.
- **Polish (open):** every row carries two equal-weight bordered buttons, so 24 outlined buttons compete with the titles; one could be a quiet text link. The "N unresolved" figure also sits at a different x in each row because the badge widths differ.
