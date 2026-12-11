# Contract: Setup page

One **Setup** page (decision D10) with a side navigation. This feature delivers three sections; the
navigation lists only sections that exist.

## Routes

| Route | Section | Notes |
|-------|---------|-------|
| `/setup` | (redirect) | 307 to `/setup/connections` |
| `/setup/connections` | Connections | GitHub, Git, Copilot CLI |
| `/setup/schedule` | Schedule | fetch time, sign-in start, notifications, last and next run, service status |
| `/setup/repositories` | Repositories | scope, keep reviewed, repository picker, repos folder |

Each route is a server component under `src/app/setup/` with one `h1` (the section name), inside a
shared layout with a `nav` (`aria-label="Setup sections"`, `aria-current="page"` on the active link)
and one `main`. At 375 px the navigation becomes a horizontal list above the content; no horizontal
page scroll (spec FR-029). A link **Back to inbox** (`/`) is always present.

## Connections

Three rows in this order, each with a status word, a one-sentence explanation and, when not ready, the
fix. Checks run in parallel on the server with a 10 s timeout each; the row layout is reserved so the page
does not shift while results arrive (`Suspense` per row, skeleton of the final height).

| Row | Statuses (text, not color alone) | Source |
|-----|----------------------------------|--------|
| GitHub | `Connected as <login>` · `Not connected` · `Token rejected` · `Missing scope: <names>` · `Fine-grained token (not supported)` · `Organisations need authorisation: <names>` · `Rate limited until <time>` · `GitHub unreachable` | `getViewer` and the last run's `failures` |
| Git | `Ready` (gh signed in, helper set, read access verified) · `Ready, read access not verified` (no repository yet) · `gh not signed in` · `git not found` · `Read access failed` | [background-service.md](./background-service.md) tool runner |
| Copilot CLI | `Installed <version>` + `Signed in as <login>` or `Sign-in not verified` · `Not installed` | `copilot --version`, Copilot's own config (research R6) |

Extra scopes are shown as a separate line: "Your token also has: <names>. The app needs only repo and
read:org." When not connected the GitHub row shows the steps: create a **classic** token with only `repo`
and `read:org`; put it as `GITHUB_TOKEN=` in the `.env` file at the project root (path shown); restart the
app; **Check again** re-runs the checks. The page never prints a token value and has no field to enter one.
A link "Setup help" for Copilot CLI points at GitHub's documentation URL (a constant).

Server action `recheckConnections()` only revalidates the page; it changes nothing stored.

## Schedule

| Control | Behaviour | Stored in |
|---------|-----------|-----------|
| Fetch time (`<input type="time">` with a visible label, 24 h) | Saves on **Save**; validated `HH:MM`; shows "Next fetch: <date and time>" after saving | `settings.fetch_time` |
| Start at Windows sign-in (switch) | Writes or removes the `Run` registry value, then reads it back; if the readback differs from the switch the section says so and does not claim success. Helper text: "Runs the app in the background when you sign in. No window opens. On by default; switch it off here to stop it." | registry (fact) and `settings.autostart` (intent) |
| Open inbox in the browser at sign-in (switch, default off) | Enabled only while the switch above is on; rewrites the `Run` value with or without `-OpenBrowser`, then reads it back. When disabled it shows "Turn on start at sign-in first". Helper text: "Also opens the inbox in your default browser when you sign in." | registry (fact) and `settings.open_browser` (intent) |
| Windows notifications (switch) | Saves at once; **Send a test notification** (button) shows a counts-only toast "Test notification" | `settings.notifications` |
| Last fetch | `Succeeded`/`Partly succeeded`/`Failed` + time + trigger + sentence from the failure vocabulary | latest `fetch_runs` |
| Next fetch | the next scheduled instant (pure function), or "Catch-up pending" when due | derived |
| Service | `App running since <time>`; `Database reachable` · `Database not reachable: how to start` | in-process, database ping |

Platform: the sign-in switch and test notification are disabled with the text "Windows only" when the
process is not on Windows. Under `SANCTUM_BACKGROUND=off` they are disabled with "Disabled in this
environment".

## Repositories

1. **Scope** (radio group, labelled): `All, except hidden` (default) / `Only selected`. Saves on change.
2. **Keep reviewed PRs with new changes** (switch, default on).
3. **Repository picker** — the list of `known_repositories` grouped by owner (`<details>` per owner,
   summary shows the owner, the repository count and the owner-level state). A search input filters by
   owner or repository (client-side). Each owner and repository row has one switch, **Shown in inbox**:
   in `All, except hidden` off means hidden; in `Only selected` on means selected. An owner switch writes an
   owner-level rule (`name = ""`) and covers repositories added later. Rows show `Private`/`Archived`
   as text markers and the count of my open PRs in that repository. **Add by name** (input + button)
   accepts `owner` or `owner/repo` for something not listed (pattern-checked). The list keeps the last
   known content when a fetch fails and says when it was last updated; before the first fetch it says "Run
   a fetch to list your repositories" with a link to the inbox. Large lists (hundreds of repositories)
   render owners collapsed and rows only when expanded.
4. **Repos folder** — text input for an absolute path and **Check folder**. Result lines: `Folder exists` /
   `Not found`; `Writable` / `Not writable`; then the inbox repositories split into `Clone found at <path>`
   and `Would be cloned on first use`. Invalid input (relative path, control characters, too long) is
   rejected with a plain reason and the stored value is kept. Nothing is cloned or changed beyond a
   temporary probe file that is deleted at once (research R13).

## Server actions (`src/app/setup/actions.ts`)

Every action starts with `"use server"`, parses its input with Zod (reject on failure with a plain
message), requires the standard Origin/Host check (built in) and returns `{ ok: true } | { ok: false;
message: string }`; it never returns or logs an exception object.

| Action | Input | Effect |
|--------|-------|--------|
| `saveSchedule` | `{ fetchTime }` | update `settings.fetch_time` |
| `setAutostart` | `{ enabled }` | registry write + readback, then `settings.autostart`; turning it off also clears `settings.open_browser` |
| `setOpenBrowser` | `{ enabled }` | rejected unless `settings.autostart` is true; rewrites the registry value with or without `-OpenBrowser`, reads it back, then `settings.open_browser` |
| `setNotifications` | `{ enabled }` | update `settings` |
| `sendTestNotification` | none | show the test toast through the notifier |
| `setScope` | `{ mode }` | update `settings.repo_scope` |
| `setKeepReviewed` | `{ enabled }` | update `settings` |
| `setRepoShown` | `{ owner, name, shown }` | apply the rule changes of one repository switch (splits an owner rule when needed) in one transaction |
| `setOwnerShown` | `{ owner, shown }` | apply the rule changes of one owner switch |
| `removeRule` | `{ kind, owner, name }` | delete one rule added by name |
| `addRuleByName` | `{ value }` | parse `owner` / `owner/repo`, insert a hidden or selected rule for the current scope |
| `checkReposFolder` | `{ path }` | validate, probe, scan; returns result lines |
| `saveReposFolder` | `{ path }` | save only after the same checks pass |
| `recheckConnections` | none | revalidate the Connections page |

Each action calls `revalidatePath` for the pages that show its data (`/`, `/setup/*`). Refresh
(`startRefresh`) lives in `src/app/actions.ts` because the inbox uses it
([inbox-data-and-states.md](./inbox-data-and-states.md)).

## Validation (Zod, `src/lib/settings/schema.ts`)

- `fetchTime`: `^([01]\d|2[0-3]):[0-5]\d$`.
- Owner: `^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$`; repository name: `^[A-Za-z0-9._-]{1,100}$`; both stored lower-case.
- Repos folder: a string of at most 240 characters, `path.isAbsolute`, no control characters, no `..` segment
  after normalisation.
- Every enum (`mode`, `kind`) is a closed list; unknown values fail.

## Accessibility and behaviour rules

- Every control has a visible label; switches use the shadcn `Switch` with its label; the picker search has
  a label; results of save and check actions appear in a `role="status"` region (errors in `role="alert"`),
  with an icon and text, never color alone.
- Focus order follows reading order; arrow keys are not required anywhere new; the existing inbox tabs keep
  theirs. Focus stays on the control after a save.
- With reduced motion on there are no transitions. In forced-colors mode every status stays distinguishable.

## Tests that exercise this contract

`tests/unit/settings-schema.test.ts`, `tests/unit/schedule.test.ts`, `tests/integration/settings-store.test.ts`,
`tests/e2e/setup-connections.spec.ts` (each row state through the fixture server control endpoint and the
fixture tool file), `setup-schedule.spec.ts`, `setup-repositories.spec.ts` (scope modes, hide and select,
owner rule, add by name, folder check), `a11y.spec.ts`, `keyboard.spec.ts`, `responsive.spec.ts`,
`visual.spec.ts`.
