# Contract: Background service, notification, sign-in start and local safety

Covers everything that runs without a window: the scheduler, the notification, the start at Windows
sign-in, the tool runner used by the connection checks, and the loopback rules.

## Process model

One Node process, `next start -H 127.0.0.1` (port 3000, or `PORT`), is the app, the scheduler and the
notifier. `src/instrumentation.ts`:

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.SANCTUM_BACKGROUND === "off") return;
  const { startBackground } = await import("@/server/background");
  startBackground();
}
```

`startBackground()` never throws: failures are logged with `logSafe` and retried at the next heartbeat.

## Scheduler (`scheduler.ts`)

1. **Start**: try the session advisory lock (key constant `0x5A4E4354`) on a dedicated held connection. If
   not obtained, return (another copy owns scheduling; pages still work). On first obtain: mark `running`
   rows older than 10 minutes as `failed`/`unknown`; insert the `settings` row if absent and, when this
   inserted it, apply the default sign-in start (below).
2. **Heartbeat** every 60 s (and once 10 s after start): mark `running` rows older than 10 minutes as
   `failed`/`unknown`; read `settings`; if there is no token, do nothing;
   compute `instant = mostRecentInstant(now, fetch_time)` and call `isDue({ now, fetchTime, lastGoodFetchAt,
   recordedInstants })`. Due means `instant` is later than the last good fetch and no run has
   `scheduled_for = instant`.
3. **Run**: insert a `running` row with `trigger = scheduled` if `now − instant < 5 min`, else `catch_up`,
   `scheduled_for = instant`; lose to a running fetch quietly (the unique index); run the fetch
   ([github-operations.md](./github-operations.md)) under a 5-minute deadline; finish the row.
4. **Notify** (only for `scheduled`/`catch_up` runs that ended `success` or `partial`): see below.
5. A failed run is **not** retried by the scheduler; the next attempt is the next instant, a restart that
   finds the instant unrecorded (never attempted), or the user pressing Refresh (spec FR-026).

Pure functions in `src/lib/settings/schedule.ts` (no clock, no database; unit-tested with fixed dates
including a daylight-saving change, a missed day, a changed fetch time and an instant that does not exist
that day):

```ts
mostRecentInstant(now: Date, fetchTime: string): Date   // local wall-clock HH:MM at or before now
nextInstant(now: Date, fetchTime: string): Date         // strictly after now
isDue(input: { now; fetchTime; lastGoodFetchAt: Date | null; recordedInstants: Date[] }): boolean
```

## Notification (`notifier.ts`)

Interface `Notifier { show(title: string, lines: string[], openUrl: string): Promise<"shown" | "failed"> }`.
Production uses Windows PowerShell with `-NoProfile -NonInteractive -EncodedCommand` (UTF-16LE base64 of a
fixed script; the only variable data is two XML-escaped strings and a URL built from `SANCTUM_URL`, default
`http://127.0.0.1:3000`). The toast has `activationType="protocol"` and `launch` set to that URL. Non-Windows
and `SANCTUM_BACKGROUND=off` use a no-op notifier that returns `"failed"` without side effects.

Rules (spec FR-020):

- After a qualifying run, compute counts (data-model.md, "New items"), scope-filtered.
- Skip with `notification = skipped_baseline` when no earlier good run exists; `skipped_off` when
  `settings.notifications` is false; `skipped_none` when every count is 0.
- Otherwise show **one** toast: title "GithubSanctum"; lines built only from integers and fixed words, for
  example `2 review requests`, `3 new comments on your PRs`, `1 new review on your PRs`; zero counts are
  omitted. Set `notification = sent` or `failed`. Manual runs never notify.
- A `Send a test notification` action (Schedule) uses the same function with the text "Test notification".

## Sign-in start (`autostart.ts`, `scripts/service.ts`, `scripts/windows/start-background.ps1`)

| Operation | Command (argument array) |
|-----------|--------------------------|
| status | `reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v GithubSanctum` → `{ enabled, openBrowser }`: exit 0 and the data equals one of the two expected commands below |
| enable | `reg add HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v GithubSanctum /t REG_SZ /d <command> /f` |
| disable | `reg delete HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v GithubSanctum /f` |

`<command>` is `powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "<repo>\scripts\windows\start-background.ps1"`,
with ` -OpenBrowser` appended when the open-in-browser setting is on. Turning that setting on or off while
sign-in start is on rewrites the value with the matching command (the script never reads the database, so the
registry value is the single carrier of the choice). With sign-in start off, the open-in-browser switch is
disabled and nothing is registered. `<repo>` comes from `process.cwd()` and is rejected if it contains `"` or a control character. The module is
a no-op that reports "unsupported" off Windows and under `SANCTUM_BACKGROUND=off`. Writing the value
is the only change outside the database and is done only from the Schedule switches, from `npm run
service:install` (`--open-browser` flag for the second variant), or once as the stored default on the very
first run (spec: default on, without the browser; the Schedule section then shows the switch as on).

`start-background.ps1` (idempotent; every external command is an argument list; exits non-zero with a log
line on failure; never prints environment values; optional switch `-OpenBrowser`):

1. If something already listens on `127.0.0.1:<PORT>`, exit 0 (single copy, spec US4-4); with `-OpenBrowser`
   it still opens the inbox once, so a second sign-in or a manual run does not leave the user with nothing.
2. `podman machine start` (ignore "already running"); `podman compose up -d` from the project root.
3. Wait up to 90 s for the database port from `.env`.
4. `npm run db:migrate`.
5. `npm run build` only if `.next/BUILD_ID` is missing.
6. `npm run start` hidden, working directory the project root, output appended to
   `%LOCALAPPDATA%\GithubSanctum\logs\background.log` (rotated at 5 MB, keep 3).
7. With `-OpenBrowser`: wait up to 60 s for `127.0.0.1:<PORT>` to answer, then `Start-Process` the inbox URL
   (`SANCTUM_URL`, default `http://127.0.0.1:3000/`) once with the default browser. If the app does not answer in
   time, nothing opens and the log says so. Without the switch nothing is opened.

## Tool runner (`src/server/exec.ts`)

```ts
runCommand(file: string, args: string[], opts: { timeoutMs: number; cwd?: string }):
  Promise<{ ok: boolean; exitCode: number | null; stdout: string; stderr: string; timedOut: boolean }>
```

`execFile` with `shell: false`, `windowsHide: true`, `maxBuffer` 1 MB, the timeout, and an environment built from
`process.env` **without** `GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`, plus `GIT_TERMINAL_PROMPT=0` and
`GCM_INTERACTIVE=never`. Output is trimmed to 4 KB and passed through `logSafe` before any use. Allowed commands
are a fixed list in the connection modules (`gh`, `git`, `copilot`, `reg`, `powershell`, `podman`); owner,
name and path values come only from Zod-validated strings. The `ToolRunner` interface wraps this so tests
(unit: stub; e2e: `SANCTUM_FIXTURE_TOOLS` file) never start a real process.

## Loopback and request safety

- `package.json`: `"start": "next start -H 127.0.0.1"`; the dev server is run with `next dev -H 127.0.0.1`
  (`dev` script updated).
- `src/proxy.ts` returns 421 when the `Host` header is not `127.0.0.1:<port>` or `localhost:<port>`;
  matcher excludes `/_next/static`, `/_next/image` and favicon. A unit test covers allowed and rejected values
  (including `127.0.0.1.evil.test`, an empty header and an IPv6 literal).
- Server actions keep Next's `Origin`/`Host` comparison. The status route is `GET` only and read-only.
- Responses from the setup and status routes send `Cache-Control: no-store`.

## Environment variables

| Name | Where | Purpose |
|------|-------|---------|
| `DATABASE_URL` | `.env` | as in 001 |
| `GITHUB_TOKEN` | `.env` (gitignored) | classic token, `repo` + `read:org`; empty placeholder in `.env.example` |
| `SANCTUM_URL` | optional | base URL used in the toast link; default `http://127.0.0.1:3000` |
| `GITHUB_API_BASE_URL` | fixture stack only | loopback URLs only (research R7) |
| `SANCTUM_BACKGROUND` | fixture stack, tests | `off` disables scheduler, sign-in start and notifications |
| `SANCTUM_FIXED_NOW` | fixture stack only | ISO time returned by `now()`; ignored unless `SANCTUM_BACKGROUND=off` |
| `SANCTUM_FIXTURE_TOOLS` | fixture stack only | path of canned tool results; ignored unless `SANCTUM_BACKGROUND=off` |

`SANCTUM_FIXED_NOW` and `SANCTUM_FIXTURE_TOOLS` are read only when `SANCTUM_BACKGROUND=off`, so a normal
installation cannot be tricked into fake time or fake tools by a stray variable.

## Tests that exercise this contract

`tests/unit/schedule.test.ts`, `tests/unit/exec-env.test.ts` (token stripped; prompts disabled),
`tests/unit/proxy.test.ts`, `tests/unit/notifier.test.ts` (text is integers only; XML escaping; no-op off
Windows), `tests/unit/autostart.test.ts` (commands and quoting with a stub runner),
`tests/integration/scheduler.test.ts` (due, catch-up once, no loop after a failure, lock held by a second
instance, restart does not repeat an instant), `tests/integration/fetch-run.test.ts` (notification outcomes).
Manual, on Windows: the sign-out/sign-in and toast checks in [quickstart.md](../quickstart.md).
