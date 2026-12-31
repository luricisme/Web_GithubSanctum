# Contract: desktop shell

The shell is the Electron main process in `desktop/`. The web app runs in one child process of it (the server) and knows it is in the desktop app only through the bridge below.

## Start

1. Take the single-instance lock. It belongs to the Chromium profile, which is at a fixed place and not in the data folder (data-model.md), so it works before the data folder is known. A second copy asks the first to show its window, then exits; with `--quit` see "Quit from outside".
2. Read `location.txt`. Missing file: use the default. **Folder missing: say which folder was not found, with Try again, Choose folder and Quit, and that running the installer again is the way to start with a new folder. Never create one in its place.** Choose folder accepts only a folder that holds data of this app.
3. Restrict access to the folder; decrypt `keys.bin` when there is one.
4. A `postmaster.pid` left by an abrupt stop: stop that server with `pg_ctl stop` on this data folder. Never look for or stop PostgreSQL by process name; the machine may run another one.
5. Start PostgreSQL on a free loopback port; compare, back up and migrate (data-model.md, "Migration state").
6. Start the server on another free loopback port; wait until it answers.
7. Open the window at `/welcome` when first start is not done, otherwise `/`. With `--background`, show no window: it is there but hidden, because Windows tells only a window that the session ends, and it loads the app when it is first shown.

`desktop/starting.html` is shown from step 2 on. It holds the app's name and one sentence, no control and no script. It is a page like any other: it uses the app's built stylesheet and passes the same gates. `desktop/build.mjs` copies that stylesheet and its fonts from `.next/static` next to it and puts the two font classes made by `next/font` on `<html>`; it fails when it cannot find them.

Failures and the missing data folder are shown in Windows' own message box, with one sentence, the log location and the buttons named above. The window has no preload script, so buttons in a page could not reach the shell.

## Bridge between the shell and the server

`desktop/server-entry.js` receives the first message on `process.parentPort`, sets `globalThis[Symbol.for("githubsanctum.desktop")]`, then loads the Next.js server. No key is placed in an environment variable or an argument, and neither is the database address: it contains the password, and git, Copilot CLI and quick checks inherit the environment.

What both sides share is in `src/lib/desktop/`: `messages.ts` (the messages below), `bridge.ts` (how the web app reads and answers them) and `scrubbed-names.ts` (the variable names no child process may receive). `desktop/` imports nothing else from `src/`. The folder is under `src/lib` because `src/lib/env.ts` and `src/proxy.ts` need it and `src/lib` may not import `src/server`.

| Direction | Message | Answer |
|---|---|---|
| shell → server | `init { databaseUrl, keys, session, exePath, dataDir }` | |
| server → shell | `saveKeys { service, value \| null }` | `{ ok }` or `{ ok: false, reason: "encryption_unavailable" \| "write_failed" }` |
| server → shell | `notify { title, lines }` | `shown` or `failed`; a click opens the window at `/` |
| server → shell | `openDataFolder` | `null` when done |
| shell → server | `busy?` | the list of running AI runs and pushes, as sentences |

Every request carries an `id` that its answer repeats; one without an answer after 10 s fails. The server's copy of the keys changes only after the shell answered `ok`.

## Window

- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, no preload script, all permission requests refused.
- Navigation and new windows: the app's own origin stays in the window; `https:` links open in the default browser; everything else is refused.
- The shell adds the header `x-sanctum-session: <random per start>` to requests to the app's own origin. In the desktop app `src/proxy.ts` refuses a request without it, so another account or program on the machine cannot use the port.

## Closing and quitting

- Closing the window hides it. The first time, a notification says the app is still running. A hidden inbox is loaded again when it is shown, because the daily fetch may have run meanwhile.
- Notification area: **Open** (also on click) and **Quit**.
- Quit asks `busy?`; when something runs, it names it and asks. Then: stop the server with everything it started (Copilot, git, quick checks), `pg_ctl stop -m fast`, exit. When Windows signs out or shuts down only the database is stopped, without the question: Windows gives a few seconds and ends the rest itself.

### Quit from outside

`GithubSanctum.exe --quit` is what the installer and the uninstaller call. It opens no window and starts nothing.

| Situation | Result |
|---|---|
| A copy is running | It quits as above, with the same question when something is running. The command waits until that copy has ended |
| No copy is running | Nothing to wait for |
| Then, in both cases | A server left by an abrupt stop is stopped (step 4 of "Start"). Exit code 0 |
| The user chose to keep the app running, or it has not ended after 60 s | Exit code 1; the app keeps running. The running copy says so with the file `kept-running` in the profile folder |

## Start at sign-in

Same registry value and switches as feature 003. The command is `"<exePath>" --background`, or `"<exePath>"` when the second switch is on. That switch reads "Open the window at sign-in" in the desktop app.

The setting is on by default. At each start the app registers it when it is on and Windows does not have it, so it also works after a new installation over kept data. The uninstaller removes the value when it starts this installation; an update keeps it.
