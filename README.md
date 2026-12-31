# GithubSanctum

One place for your GitHub pull requests: the ones you opened and the ones waiting for your review. You
can review them, answer review comments and push the fixes, with or without AI. Nothing is written to
GitHub before you see it and confirm it.

It is a desktop app for Windows 11. Everything stays on your computer: there is no server of ours and no
account to make, and each person has their own data.

- [Install and use the app](#install-and-use-the-app)
- [Develop the app](#develop-the-app)

What the app does and why is in [docs/product.md](docs/product.md); the engineering rules are in the
[constitution](.specify/memory/constitution.md).

## Install and use the app

### What you need

- Windows 11 (64-bit) and about 1 GB of free space. No administrator rights.
- A GitHub account and a [token](#the-keys) for it.
- Only to fix code and push it: [Git](https://git-scm.com/download/win), signed in to GitHub.
- Only for AI reviews and fixes: Git and the GitHub Copilot CLI, signed in with your own Copilot account.

**Setup, Connections** in the app says whether Git and Copilot CLI are there. The app never gives them
your keys.

### Install

1. Download `GithubSanctum-Setup-<version>.exe` from the
   [releases](https://github.com/luricisme/Web_GithubSanctum/releases) and run it.
2. Windows may show "Windows protected your PC", because the installer has no digital signature. Choose
   **More info**, then **Run anyway**. A company computer may not allow that; ask your IT department.
3. Choose the **data folder**, or keep the one that is filled in. Your database, its backups, the logs and
   your saved keys go there. Do not choose a folder that OneDrive or Dropbox copies.
4. Start GithubSanctum. The first start takes longer, because it creates the database.
5. Enter your [keys](#the-keys). Only GitHub is needed; you can skip the others and add them later.

The path of your Windows profile and of the data folder must have no accented letters (such as `Đ` or `é`):
the database cannot use such a path, and the installer refuses it.

### The keys

You enter them on the first start and change or remove them in **Setup, Connections**. They are saved
encrypted for your Windows account and are never shown again.

- **GitHub** (needed): create a [classic token](https://github.com/settings/tokens/new) with only the `repo`
  and `read:org` permissions. Fine-grained tokens are not supported. If your organisation uses single
  sign-on, authorise the token for it on GitHub.
- **Jira** (optional): adds the Jira issues that a pull request names to its AI review. The address of your
  Jira site, your email and an API token, if possible of a read-only account.
- **Zephyr** (optional, needs Jira): adds the test steps of linked Zephyr Squad tests. The address, access key
  and secret key.

### Every day

- The app fetches your pull requests once a day and shows a notification with counts only. Set the time in
  **Setup, Schedule**.
- Closing the window does not stop the app: its icon stays in the notification area next to the clock. Click it
  to open the window again; right-click and choose **Quit** to stop the app.
- It starts when you sign in to Windows, without its window. Switch that off in **Setup, Schedule**.

### Update

Run the installer of the new version. It closes the app, asks first when an AI run or a push is under way, and
keeps your data and your keys. There are no automatic updates.

### Restore a backup

Before a new version changes the database, the app copies it to `backups` in the data folder and keeps
the last five copies. Each is a folder named after its time (UTC). To go back to one:

1. Open the data folder, then quit GithubSanctum.
2. Rename `pgdata` to `pgdata.old`. Leave `database-password` where it is: the backup needs it.
3. Copy the backup folder out of `backups` into the data folder and name the copy `pgdata`.
4. To stay on the older version, install that version now. Otherwise the app updates the restored data again.
5. Start GithubSanctum. When everything is there, delete `pgdata.old`.

Everything you did after the backup is only in `pgdata.old`. Saved keys are not part of a backup and
stay as they are.

### Remove your data

Uninstalling the app keeps your data, so that installing it again finds it. To remove it as well:

1. Uninstall GithubSanctum in the Windows settings.
2. Delete the data folder. If you no longer know where it is, `%LOCALAPPDATA%\GithubSanctum\location.txt`
   names it. This deletes your unsent drafts, rules, settings, saved keys and the backups.
3. Delete `%LOCALAPPDATA%\GithubSanctum`. If you also ran the app from a checkout, its
   [backups](#back-up-and-restore) are there too.
4. Delete the tokens you made for the app on GitHub and in Jira and Zephyr.

### When something goes wrong

The logs are in `logs` in the data folder: `app.log` for the app, `postgres.log` for the database. They hold no
keys, but they can hold names of repositories, so look before you send one to somebody.

## Develop the app

A checkout runs as a local web app on `127.0.0.1`, with its own database in Podman and its keys in a `.env`
file. That is for development and CI only, and it shares nothing with an installed desktop app. While both run,
each fetches and notifies by itself.

### Prerequisites

| Tool                          | Why                                                                | Check                                                           |
| ----------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------- |
| Node 22 (pinned in `.nvmrc`)  | runtime; `npm install` refuses any other major (`engine-strict`)   | `node -v`                                                       |
| npm (ships with Node 22)      | the only package manager; `package-lock.json` is the only lockfile | `npm -v`                                                        |
| Podman, machine started       | local database and visual baselines                                | `podman machine start`                                          |
| A compose provider for Podman | `podman compose` needs one on `PATH`                               | `uv tool install podman-compose`, then `podman compose version` |
| Chrome or Chromium            | performance and sloplint checks                                    | Playwright installs Chromium in setup below                     |

Switch Node with `nvm install 22 && nvm use 22` (nvm, nvm-windows or fnm). Without a version
manager, unpack the Node 22 archive from nodejs.org and put its folder first on `PATH`.

### Setup

```sh
npm ci
npx playwright install chromium
cp .env.example .env        # Windows cmd: copy .env.example .env
```

`.env` is gitignored. The values in `.env.example` are placeholders for a local-only database and
work as they are. If another PostgreSQL already listens on port 5432, set `POSTGRES_PORT` in `.env`
to a free port (for example 55432) and use the same port in `DATABASE_URL`.

No secret, token or credential is needed to build, run or test the project. To see your own pull
requests you add a GitHub token as described in [Connect GitHub in a checkout](#connect-github-in-a-checkout).

### Run the app

```sh
npm run build
npm start                   # http://127.0.0.1:3000 (loopback only, never the network)
```

Or `npm run dev` for the development server. The app needs the database for the inbox; without it
the home page says so and points to how to start it.

### Connect GitHub in a checkout

1. Create a token as described in [The keys](#the-keys).
2. Put it in the `.env` file as `GITHUB_TOKEN=` followed by the token. Never commit it: `.env` is
   gitignored, and the token stays on the server (it is never sent to the browser, stored in the
   database or logged).
3. Restart the app, open **Setup, Connections** and press **Check again**. If your organisation uses
   single sign-on, authorise the token for it on GitHub.
4. Open the inbox and press **Refresh** for the first fetch.

The app writes to GitHub only after you confirm: a review, replies and resolved threads, and a normal
(never forced) push to the pull request branch. Git and the Copilot CLI use their own sign-ins; the app never gives
them the token.

### Background app from a checkout

The desktop app does this by itself. On Windows a checkout can also start when you sign in. No window opens, and nothing is sent anywhere
but GitHub.

- **Setup, Schedule** has the daily fetch time, a switch for a counts-only Windows notification
  after the daily fetch, and two switches: **Start when I sign in to Windows** (on by default, and
  switched off the same way) and **Open the inbox in the browser at sign-in** (off by default).
- From a terminal: `npm run service:install` (add `-- --open-browser` to open the inbox too),
  `npm run service:uninstall` and `npm run service:status`. They add, remove and read one value
  under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`; nothing else outside the project changes.
- The start script is [scripts/windows/start-background.ps1](scripts/windows/start-background.ps1). It
  starts Podman and the database, builds the app when the checkout has moved, backs up the database,
  applies migrations and starts the app. Its log is
  `%LOCALAPPDATA%\GithubSanctum\logs\background.log` (rotated at 5 MB).
- If the computer was off at the fetch time, the first fetch after it is back catches up once.
- Only one copy schedules at a time. The app answers on `127.0.0.1` only and refuses a request whose
  `Host` is not loopback.

The full walkthrough, including checks on a real machine, is in the
[quickstart](specs/003-github-connection-inbox/quickstart.md).

### Run the database

```sh
npm run db:up               # podman compose up -d (PostgreSQL 17 on 127.0.0.1)
npm run db:check -- --wait  # waits up to 30 s until it answers
npm run db:migrate          # applies versioned migrations; safe to run again
```

Stop it with `podman compose stop`. The schema is in
[src/server/db/schema.ts](src/server/db/schema.ts) and documented in
the `data-model.md` files under [specs/](specs/) that the schema file names. Change it only through a new
migration: edit the schema, then `npx drizzle-kit generate`, and commit the SQL in `drizzle/`.

#### Back up and restore

`npm run db:backup` writes a dump to `%LOCALAPPDATA%\GithubSanctum\backups` and keeps the last five. The
sign-in start script runs it before every migration. To restore one, stop the app, then (PowerShell):

```sh
podman compose cp <dump.sql> db:/tmp/restore.sql
podman compose exec db psql -U sanctum -d sanctum -v ON_ERROR_STOP=1 -f /tmp/restore.sql
```

### Build the installer

```sh
npm run desktop:build       # dist/GithubSanctum-Setup-<version>.exe, on Windows with Node 22
npm run desktop:smoke       # installs, starts, updates and removes it on this computer
```

`desktop:build` packs only what the app needs to run and stops when it finds anything else. `desktop:smoke`
uses the real installation places of your Windows account, so it runs only while GithubSanctum is not
installed, and removes everything it made. The design is in
[specs/014-desktop-app](specs/014-desktop-app/plan.md).

### Checks

Every check is one npm script. CI runs the same scripts, so a local result matches the pull
request result. Exit code 0 is a pass.

| Script                       | What it checks                                                                    | Fails when                                                              |
| ---------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `npm run typecheck`          | strict TypeScript                                                                 | any type error (file, line, message)                                    |
| `npm run lint`               | ESLint, including "client code never imports `src/server`"                        | any lint error (file, line, rule)                                       |
| `npm run format:check`       | Prettier                                                                          | any unformatted file (run `npx prettier --write .`)                     |
| `npm run lockfile:check`     | npm is the only package manager                                                   | a lockfile other than `package-lock.json` is tracked                    |
| `npm run check:tokens`       | no raw colour, font, size or spacing value outside `src/styles/tokens.css`        | a literal value (file:line and the value)                               |
| `npm run check:contrast`     | WCAG AA contrast of every pair in `src/styles/contrast-pairs.json`, light + dark  | a pair below its minimum, or a missing token (theme, tokens, ratio)     |
| `npm run check:hairline`     | the Hairline figure is reached only through `HairlineFigure.tsx`                  | another file imports the figure or engine, or the wrapper               |
| `npm run test:unit`          | Vitest unit tests, GitHub contract tests, tooling guards                          | a failing test, or any request not served by a recorded fixture         |
| `npm run test:integration`   | Vitest against the database (start it first)                                      | a failing test; a stopped database gives one message with the fix       |
| `npm run test:e2e`           | Playwright on the production build: pages, accessibility (axe, WCAG 2.2 AA), INP  | a failing test, an axe violation (rule and node), INP of 200 ms or more |
| `npm run test:visual`        | screenshots at 375, 768 and 1280 px                                               | any pixel difference; diff images land in `test-results/`               |
| `npm run test:visual:podman` | the same, inside the pinned Playwright image (use this locally)                   | any pixel difference                                                    |
| `npm run test:visual:update` | regenerates the baselines in the pinned image                                     | not a check                                                             |
| `npm run perf`               | Lighthouse CI, 3 runs, median (run `npm run build` first)                         | LCP of 2.5 s or more, CLS of 0.1 or more, TBT over 200 ms               |
| `npm run sloplint`           | Hallmark sloplint gate on every inbox view and Setup page, rendered (build first) | any FAIL, any unwaived REFLEX, or the render tier did not run           |
| `npm run db:check`           | database connectivity                                                             | unreachable, with the command that fixes it                             |
| `npm run verify`             | typecheck, lint, format, design checks, unit, build, e2e, perf, sloplint in order | the first failing step                                                  |

`verify` needs the database running (`npm run db:up`): the browser, performance and design checks start
the fixture stack, which creates a database of its own (`sanctum_e2e`) next to yours. Run
`test:integration` and `test:visual:podman` separately.

`perf` uses the Chrome that Lighthouse finds (set `CHROME_PATH` to choose one). `sloplint` uses
`CHROME_PATH`, or the Playwright Chromium.

### Inbox states

The home page reads your stored pull requests from the local database. Each state and notice has its
own address, so it can be reviewed and screenshotted:

| Address                     | State                                                  |
| --------------------------- | ------------------------------------------------------ |
| `/`                         | the inbox                                              |
| `/?state=loading`           | loading (skeleton rows)                                |
| `/?state=empty-none`        | empty: nothing open (Hairline figure)                  |
| `/?state=empty-hidden`      | empty: no repositories selected                        |
| `/?state=empty-unconnected` | empty: not connected to GitHub                         |
| `/?state=empty-no-match`    | empty: filters match nothing                           |
| `/?state=failed`            | fetch failed (no figure)                               |
| `/?state=service-down`      | the database or `.env` is missing (no figure)          |
| `/?notice=out_of_date`      | the inbox with the "latest fetch failed" notice        |
| `/?notice=partial`          | the inbox with the "some organisations missing" notice |
| `/?notice=rate_limited`     | the inbox with the rate-limit notice                   |

An unknown or repeated value shows the normal inbox. The design system is `design.md` and
`src/styles/tokens.css`; they change only through a dedicated spec.

### Visual baselines

The baselines in `tests/e2e/visual.spec.ts-snapshots/` cover the default inbox in light and dark,
each state and notice in light, and each Setup page in light and dark, at 375, 768 and 1280 px. They are generated in the same
Playwright image
CI uses, so they match pixel for pixel. Screenshots taken directly on Windows or macOS will not
match. To compare locally, use `npm run test:visual:podman`.

When a change to the page is intended:

```sh
npm run test:visual:update
```

Review the new images before committing them. CI never updates baselines: a difference fails the
`visual` job and uploads the expected, actual and diff images as the `visual-diffs` artifact.

### GitHub fixtures

Tests never call the real GitHub API. All GitHub access goes through
[src/server/github](src/server/github/README.md), and unit tests answer it from recorded files in
[tests/fixtures/github](tests/fixtures/github/README.md). That README explains how to record a
fixture with `gh api` and strip private data before saving it. The browser tests and the
performance and design checks run against `npm run stack:fixture`: a local fixture GitHub server,
a database of its own and the production build, with no token and no network.

### Continuous integration

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on every pull request with the jobs
`static`, `unit`, `ai`, `integration`, `e2e`, `visual`, `perf`, `sloplint` and `desktop`, then `CI gate`, which
fails unless every one of them succeeded. No job needs a secret, so pull requests from forks run
the full set.

#### Branch protection (one-time, repository owner)

Branch protection should require only `CI gate`. Adding or renaming a job then changes the gate in
the same pull request, so no check can drop out silently.

1. On GitHub, open **Settings → Branches** and add a branch protection rule for `main`.
2. Enable **Require status checks to pass before merging**.
3. Search for and select **CI gate** (it appears after the workflow has run once).
4. Enable **Require branches to be up to date before merging**.
5. Save the rule.
