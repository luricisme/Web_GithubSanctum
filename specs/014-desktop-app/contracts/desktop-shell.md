# Contract: desktop shell

The shell is the Electron main process in `desktop/`. The web app runs in one child process of it (the server) and knows it is in the desktop app only through the bridge below.

## Start

1. Take the single-instance lock. A second copy asks the first to show its window, then exits.
2. Read `location.txt`. Missing file: use the default. **Folder missing: show "data folder not found" with Try again, Choose folder, Quit. Never create one in its place.**
3. Restrict access to the folder, decrypt `keys.bin` or create it.
4. A `postmaster.pid` left by an abrupt stop: stop that server with `pg_ctl stop` on this data folder. Never look for or stop PostgreSQL by process name; the machine may run another one.
5. Start PostgreSQL on a free loopback port; compare, back up and migrate (data-model.md, "Migration state").
6. Start the server on another free loopback port; wait until it answers.
7. Open the window at `/welcome` when first start is not done, otherwise `/`. With `--background`, open no window.

A small static page shows "Starting" from step 2 on. Any failure replaces it with one sentence, the log location and **Quit**.

## Bridge between the shell and the server

`desktop/server-entry.js` receives the first message on `process.parentPort`, sets `globalThis[Symbol.for("githubsanctum.desktop")]`, then loads the Next.js server. No key is placed in an environment variable or an argument.

| Direction | Message | Answer |
|---|---|---|
| shell → server | `init { keys, session, exePath, dataDir }` | |
| server → shell | `saveKeys { service, value \| null }` | `{ ok }` or `{ ok: false, reason: "encryption_unavailable" \| "write_failed" }` |
| server → shell | `notify { title, lines }` | `shown` or `failed`; a click opens the window at `/` |
| server → shell | `openDataFolder` | |
| shell → server | `busy?` | the list of running AI runs and pushes, as sentences |

The server's copy of the keys changes only after the shell answered `ok`.

## Window

- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, no preload script, all permission requests refused.
- Navigation and new windows: the app's own origin stays in the window; `https:` links open in the default browser; everything else is refused.
- The shell adds the header `x-sanctum-session: <random per start>` to requests to the app's own origin. In the desktop app `src/proxy.ts` refuses a request without it, so another account or program on the machine cannot use the port.

## Closing and quitting

- Closing the window hides it. The first time, a notification says the app is still running.
- Notification area: **Open** (also on click) and **Quit**.
- Quit asks `busy?`; when something runs, it names it and asks. Then: stop the server, `pg_ctl stop -m fast`, exit. The same happens when Windows signs out or shuts down, without the question.

## Start at sign-in

Same registry value and switches as feature 003. The command is `"<exePath>" --background`, or `"<exePath>"` when the second switch is on. That switch reads "Open the window at sign-in" in the desktop app.

## Import

`GithubSanctum.exe --import="<file.sql>"` loads a v0.1.0 dump made with `pg_dump --inserts`. It is refused unless the app is not running and the database has no rule sets, drafts, runs or pull requests. It runs in one transaction, before migration.
