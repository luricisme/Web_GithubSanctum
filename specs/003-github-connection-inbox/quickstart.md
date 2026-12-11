# Quickstart: Validating GitHub Connection and PR Inbox

A run-through that proves the feature end to end. Part A needs no GitHub account and no Windows
features (this is what CI runs). Part B uses your own token and Windows. Assumes Features 001 and 002
are merged, Node 22 (`.nvmrc`), Podman, and `npm ci` done.

## A. Everything offline, on the fixture stack

### A1. Static and unit checks

```text
npm run typecheck && npm run lint && npm run format:check
npm run check:tokens && npm run check:contrast && npm run check:hairline
npm run test:unit
```

Expect: all pass. The unit run includes the GitHub contract tests (every CI, review, draft and changed
case, all pages, the 1,000 cap, partial errors, every error code), schedule maths, scope filter, diff
counts, the child-process environment without the token, and the `Host` allowlist.

### A2. Database tests

```text
npm run db:up
npm run db:migrate
npm run test:integration
```

Expect: five new tables; a second migrate changes nothing; the fetch run replaces rows atomically and a
failed run keeps them; two simultaneous runs leave one `running` row; the scheduler fetches once for a
missed instant, never repeats it, and a second instance does not schedule.

### A3. Run the app on the fixture stack

```text
npm run build
npm run stack:fixture        # http://127.0.0.1:3000 (fixture GitHub on :4010)
```

| Address / action | Expect (spec) |
|------------------|---------------|
| `/` | Real rows from the seeded fixture; no "Sample data" marker; last-fetched time; **My PRs** and **Awaiting my review** tabs; Draft and **New changes since my review** labels; no `new` badge (US1) |
| Row → **Open on GitHub** | A link to the PR's `https://github.com/...` URL in a new tab; **Open in app** shows "Not available yet" |
| **Refresh** | Button shows "Fetching…", then "Updated <time>"; no second fetch if pressed twice (US1-6) |
| Fixture control `rate_limited`, then Refresh | Notice "GitHub's request limit is reached…", Refresh disabled until the time shown, rows stay (US6-7) |
| Fixture control `unauthorized`, then Refresh | Out-of-date notice with the previous rows (US6-6) |
| `/setup/connections` | GitHub, Git, Copilot CLI rows with text statuses; no token value anywhere (US5-1..3) |
| Fixture control `missing_scope`, `extra_scope`, `sso_partial` | Row names the missing scope, flags the extra scope, lists organisations needing authorisation |
| `/setup/schedule` | Fetch time, switches (disabled with "Disabled in this environment"), last and next run (US5-4) |
| `/setup/repositories` | Scope radio, keep-reviewed switch, grouped picker with search, add by name, repos folder check (US2, US5-5) |
| Hide a repository / switch to Only selected | `/` updates at once, with no fetch (US2-2..5) |
| `/?state=service-down` and the six 002 addresses | Each renders its state; `service-down` has no figure (US6) |

### A4. Browser tests and gates

```text
npm run test:e2e
npm run test:visual
npm run perf
npm run sloplint
npm run check:bundle
```

Expect: all pass; axe has zero violations on every view in both themes; Hallmark gate has zero FAIL;
LCP < 2.5 s, CLS < 0.1, INP < 200 ms on `/` and each Setup section; `check:bundle` finds no Octokit, token
name or server path in client files. Visual baselines change only through `npm run test:visual:update`.

### A5. Negative checks (revert each afterwards)

- Add `fetch("https://example.com")` in `src/server/github/` outside the transport: lint or the contract
  test must fail. Make an operation send a `mutation`: the read-only guard test must fail.
- Remove `GITHUB_TOKEN` from the child-process strip list: `exec-env.test.ts` must fail.
- Request `/` with `Host: evil.test`: expect 421.
- Put `GITHUB_TOKEN` text into a client component: `check:bundle` must fail.

## B. Your own machine (Windows 11, real token)

1. Create a classic token with only `repo` and `read:org`; put `GITHUB_TOKEN=<token>` in `.env` (gitignored;
   never commit it). `npm run build`.
2. `npm run service:install`, then `npm run service:status` (expect "enabled"). Sign out and sign in to Windows.
   Within one minute, with no window opened: `http://127.0.0.1:3000` answers, the database container is
   running, and `%LOCALAPPDATA%\GithubSanctum\logs\background.log` shows a clean start with no token in it (US4-1).
   Run `npm run service:uninstall`, sign out and in: nothing starts (US4-2). Start the script by hand twice: still
   one copy (US4-4). With the default (open-in-browser off) no browser opens at sign-in (US4-5); turn **Open inbox in
   the browser at sign-in** on in `/setup/schedule`, sign out and in: the inbox opens once in the default browser (US4-6);
   turn **Start at Windows sign-in** off: the browser switch becomes disabled (US4-7).
3. Open `/setup/connections`: GitHub shows your login and exactly `repo`, `read:org`; Git shows Ready (with
   read access verified once a repository is in the inbox); Copilot CLI shows the installed version and your
   login or "Sign-in not verified" (US5). Check that fine-grained or extra scopes are reported.
4. Open `/`, press **Refresh** and time it: your open PRs appear within 30 s for up to 100 PRs (SC-002); compare counts
   with GitHub's "Created by you" and "Review requests" pages; a draft shows **Draft**; a PR you reviewed that got
   new commits shows **New changes since my review**.
5. In `/setup/repositories`, confirm the picker lists the repositories your token can access, grouped by owner;
   hide one and select an organisation in the other mode; the inbox follows at once.
6. In `/setup/schedule`, **Send a test notification**: a Windows toast appears; clicking it opens the inbox.
   Set the fetch time two minutes ahead and leave the app idle: a run with trigger `scheduled` appears; with
   something new since the previous fetch a counts-only toast appears, otherwise none; the very first fetch after
   a fresh database never notifies (US3).
7. Put the machine to sleep across the fetch time and wake it: one catch-up fetch within two minutes (SC-003).
8. With `.env` renamed or the database stopped, open `/`: the `service-down` view says what is missing and how
   to start it, with no connection string or stack trace (FR-023).
9. Search the log, the database (`select * from fetch_runs`) and the page HTML for your token: 0 matches (SC-005).
10. Turn the network off and reload `/`: the stored rows appear in under 1 second (SC-001). Time a first-time setup
    from token to populated inbox using only the in-app instructions: under 5 minutes (SC-008).

## Coverage map

| Spec story | Main tests |
|------------|-----------|
| US1 real inbox | contract tests, `view.test.ts`, `fetch-run.test.ts`, `inbox.spec.ts`, visual |
| US2 repository scope | `scope.test.ts`, `settings-store.test.ts`, `setup-repositories.spec.ts` |
| US3 daily fetch and notification | `schedule.test.ts`, `scheduler.test.ts`, `notifier.test.ts`, B6, B7 |
| US4 start at sign-in | `autostart.test.ts`, B2 |
| US5 Setup page | `setup-*.spec.ts`, `settings-schema.test.ts`, connection tool tests, B3 |
| US6 states | `states.spec.ts`, `inbox.spec.ts`, A3 control-endpoint steps |
| Quality gates | A4, `a11y.spec.ts`, `keyboard.spec.ts`, `responsive.spec.ts` |
