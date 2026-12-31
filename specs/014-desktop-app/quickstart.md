# Quickstart: checking the desktop app

Rules for live checks: `docs/test-repository.md`. Use a token of the test account, never your own, when an agent runs these.

## Prerequisites

Windows 11, Node 22, `npm ci`. No Podman is needed for the desktop app itself.

```sh
npm run desktop:build     # dist/GithubSanctum-Setup-<version>.exe
npm run desktop:smoke     # what CI runs: install, start, save a key, quit, start again, update, uninstall
```

## By hand, on a clean machine

Use a machine or virtual machine that never had the project's tools, with a Windows account whose name has Vietnamese letters.

| # | Do | Expect |
|---|---|---|
| 1 | Run the installer | No administrator prompt. A data folder step with a default filled in |
| 2 | Choose a network drive, then a folder with other files | Both refused, with the reason |
| 3 | Choose `D:\Dữ liệu\Sanctum`, finish, open the app | First-start screen; the folder now has `pgdata`, `database-password`, `logs` |
| 4 | Save a made-up GitHub token | "GitHub did not accept this token. Nothing was saved." |
| 5 | Save a valid one, press **Go to the inbox**, **Refresh** | Inbox loads with no restart |
| 6 | Setup, Connections | Connected account shown, no part of the key |
| 7 | Close the window, open the app again | Same window, no second copy |
| 8 | End the app in Task Manager, open it | Starts normally, data there |
| 9 | Notification area, **Quit** | After 10 s no `GithubSanctum.exe`, and no `postgres.exe` from the installation folder |
| 10 | Rename the data folder, open the app | It names the missing folder and offers to choose, and mentions the installer; no empty database is made |
| 11 | Install a newer build while the app is in the notification area | The app closes by itself; no data folder question; data and keys kept; one new folder in `backups` |
| 12 | Uninstall while the app is running | The app closes by itself. Data folder still there |
| 13 | Delete the data folder, run the installer | The data folder step is back and names the missing folder; the app then starts with a new database |

## Keys do not leak (SC-004)

With recognisable fake values accepted by the fixture servers, search `pgdata`, `backups`, `logs`, the Chromium profile, every page's HTML and the environment and command line of each child process. Expect no match. `keys.bin` must not contain them in readable form.

## Bringing over v0.1.0 data

With the web version's database running, in its checkout:

```sh
podman compose exec -T db pg_dump -U sanctum -d sanctum --inserts --clean --if-exists > old.sql
```

Quit the desktop app, then run `GithubSanctum.exe --import="C:\path\old.sql"`. Expect the same rule sets, drafts and activity. The old database is only read.
