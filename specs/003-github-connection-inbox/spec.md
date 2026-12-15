# Feature Specification: GitHub Connection and PR Inbox

**Feature Branch**: `003-github-connection-inbox`

**Created**: 2026-12-10

**Status**: Draft

**Roadmap**: Feature 003 from docs/product.md: GitHub connection + PR inbox (depends on 002).

**Input**: User description: "Feature 003 from docs/product.md: GitHub connection + PR inbox". Roadmap intent: "GitHub connection, repository scope setting, the two PR lists (drafts labelled) with daily 06:00 fetch, manual refresh and Windows notification (6.1), app and local database starting at Windows sign-in (D8), Setup page: Connections, Schedule, Repositories (6.4 partial)."

## Clarifications

### Session 2026-12-10

- Q: Should the first fetch notify? → A: No. The first successful fetch only records the baseline and never notifies.
- Q: In Only selected mode, where does the list of repositories to choose from come from? → A: The app fetches every repository the token can access (and their organisations) and lists them all in the Repositories section, so I can choose which ones to work with; the list does not depend on which PRs were fetched.
- Q: Should signing in to Windows also open the inbox in the browser? → A: Only if I turn it on. Starting at sign-in runs the app in the background with no window; a separate setting, off by default, also opens the inbox in the default browser at sign-in. Both settings are in Setup, Schedule.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Connect GitHub and see my real PR inbox (Priority: P1)

As the developer, after I put my GitHub token where the app reads it (server side, never in the browser), I open the home page and see my two real PR lists, **My PRs** and **Awaiting my review**, in the inbox designed in feature 002. Each row shows what product brief 6.1 lists for that tab. Draft PRs carry a **Draft** label. The header shows when data was last fetched and a **Refresh** button that fetches again on demand.

**Why this priority**: Without a real connection and real rows there is no product. Every later feature (PR detail, AI review, resolve) starts from a PR picked in this inbox.

**Independent Test**: With a token configured and the GitHub API replaced by recorded responses, open the home page, switch tabs, press Refresh, and compare rows with the recorded PRs. Delivers a working read-only inbox even before scheduling, notifications or the Setup page exist.

**Acceptance Scenarios**:

1. **Given** a valid token and open PRs I authored, **When** I open the home page after a fetch, **Then** **My PRs** lists exactly those PRs, each with repository, PR number and title, branch, draft state, CI status, review state, number of unresolved threads and last updated time.
2. **Given** open PRs where my review, or a team I belong to, is requested, or that are assigned to me and not authored by me, **When** I open **Awaiting my review**, **Then** each row shows repository, PR number and title, author, branch, draft state, CI status, review state, files changed, lines added and removed, and last updated time.
3. **Given** I already reviewed a PR and it received commits after my review, and the setting **Keep reviewed PRs with new changes** is on, **When** I open **Awaiting my review**, **Then** that PR is listed with the label **New changes since my review**; with the setting off it is not listed.
4. **Given** a draft PR, **When** I read its row, **Then** it shows the **Draft** label, and the existing "hide drafts" control removes draft rows.
5. **Given** the inbox, **When** I filter by repository, search by title or number, or sort by last updated, **Then** the rows update; sorting by last updated, newest first, is the default.
6. **Given** a fetch in progress, **When** I press **Refresh**, **Then** the button shows that a fetch is running and does not start a second one; when it finishes the rows and the last-fetched time update.
7. **Given** any row, **When** I choose "open on GitHub", **Then** the PR opens on GitHub in the browser; "open in app" stays visibly present but inactive with a short "not available yet" notice until feature 004.
8. **Given** the inbox shows real data, **When** I look at the page, **Then** the sample-data marker from feature 002 is gone and no sample PR is ever shown as if it were real.

---

### User Story 2 - Choose which repositories I see (Priority: P1)

As the developer, I decide which repositories appear in the inbox on the Setup page, Repositories section: **All, except hidden** (default: every repository where I author a PR or am asked to review, and I can hide some) or **Only selected** (I pick repositories or organisations; PRs elsewhere are not shown, even review requests). I can also turn **Keep reviewed PRs with new changes** on or off (default on).

**Why this priority**: Product decision D17 makes scope a setting, and people on many repositories need to cut noise on day one. It decides which PRs are shown and counted.

**Independent Test**: On recorded data spanning several repositories and organisations, switch the scope between both modes, hide and select repositories, and check which rows appear. Delivers a correct, personal inbox.

**Acceptance Scenarios**:

1. **Given** a fresh install, **When** I open the inbox, **Then** the scope is **All, except hidden** with nothing hidden, and PRs from every repository I am involved in are shown.
2. **Given** **All, except hidden**, **When** I hide a repository, **Then** its PRs disappear from both lists, and the Repositories section lists it as hidden with a way to show it again.
3. **Given** **Only selected**, **When** I select a repository or an organisation, **Then** only PRs in the selected repositories (or any repository of a selected organisation) appear, including review requests.
4. **Given** **Only selected** with nothing selected, **When** I open the inbox, **Then** both lists are empty and the empty state says no repositories are selected and links to the Repositories section.
5. **Given** I change the scope or the keep-reviewed setting, **When** I return to the inbox, **Then** it reflects the change at once from the stored data, with no wait for a new fetch, because every PR involving me is fetched and the scope only decides which ones are shown.
6. **Given** the Repositories section, **When** I open it, **Then** it lists every repository my token can access, grouped by organisation or owner, with its state (shown, hidden, selected) and the number of my open PRs in it; I can hide or select repositories or whole organisations from this list, search it, and also type a name that is not listed.

---

### User Story 3 - The inbox is ready every morning, without opening the app (Priority: P2)

As the developer, the app fetches the state of every PR in both lists every day at 06:00 local time, in the background, so the inbox is ready when I start work. If the machine was off or asleep at that time, the fetch runs as soon as the app is running again. After the daily fetch, a Windows notification tells me, with counts only, when something is new (review requests, new comments or new reviews on my PRs); clicking it opens the inbox. The fetch only reads; it never starts an AI run and writes nothing to GitHub.

**Why this priority**: This is the "ready when I start work" promise of D8 and D15. The inbox is already useful with manual Refresh, so this follows the first two stories.

**Independent Test**: With a controllable clock and recorded data, trigger the scheduled time, check that data is fetched and stored, that a missed time is caught up at next start, and that the notification shows the right counts or is silent when nothing is new. Delivers the unattended daily fetch.

**Acceptance Scenarios**:

1. **Given** the app is running in the background, **When** local time reaches the configured fetch time (default 06:00), **Then** the app fetches both lists and stores the result, without any window open.
2. **Given** the machine was off or asleep at the fetch time, **When** the app is running again, **Then** it fetches within two minutes, once, not once per missed day.
3. **Given** the daily fetch finished and something is new since the previous fetch, **When** notifications are on, **Then** I get one Windows notification with counts only (for example "2 review requests, 3 new comments on your PRs"), and clicking it opens the inbox.
4. **Given** the daily fetch finished and nothing is new, or it is the first-ever successful fetch, **When** it ends, **Then** no notification appears.
5. **Given** notifications are off in Setup, **When** the daily fetch finds new items, **Then** no notification appears.
6. **Given** the daily fetch fails (no network, token rejected, rate limit), **When** I next open the inbox or Setup, **Then** they say when the last fetch ran and that it failed, with the reason in plain words.
7. **Given** any fetch (daily or manual), **When** it runs, **Then** it performs no write to GitHub and starts no AI run.

---

### User Story 4 - Starts with Windows, so I never launch it (Priority: P2)

As the developer, the app and its local database start in the background when I sign in to Windows (setting on by default, can be turned off), so that the daily fetch and the inbox work without my starting anything. Starting in the background opens no window. A second setting, off by default, also opens the inbox in my default browser at sign-in. Both are switches in Setup, Schedule.

**Why this priority**: Decision D8. Without it the 06:00 promise depends on remembering to launch the app. The feature remains usable manually without it.

**Independent Test**: Enable the setting, sign out and back in, and check that the app answers and the database is reachable with nothing started by hand; disable the setting and check that neither starts. Delivers a hands-free local service.

**Acceptance Scenarios**:

1. **Given** the start-at-sign-in setting is on, **When** I sign in to Windows, **Then** the app and its local database are running in the background within one minute, with no window opened.
2. **Given** the setting is off, **When** I sign in to Windows, **Then** nothing is started.
3. **Given** the database or the app cannot start, **When** I open the app or its Setup page, **Then** it says what is not running and how to start it, in plain words.
4. **Given** the app is already running, **When** I sign in again or start it by hand, **Then** no second copy runs.
5. **Given** the start-at-sign-in setting is on and **Open inbox in the browser at sign-in** is off (default), **When** I sign in to Windows, **Then** no browser window or tab opens; I open the inbox myself or from a notification.
6. **Given** both settings are on, **When** I sign in to Windows, **Then** once the app is ready the inbox opens in my default browser, exactly once per sign-in.
7. **Given** the start-at-sign-in setting is off, **When** I look at Schedule, **Then** the open-in-browser switch is shown but disabled with a short reason, and nothing opens at sign-in.

---

### User Story 5 - Setup page: Connections, Schedule, Repositories (Priority: P2)

As the developer, I open one **Setup** page with a side navigation and the three sections this feature delivers:

- **Connections**: GitHub (connected account and its token scopes, how to connect when missing), Git (whether clone and push credentials work through `gh`), Copilot CLI (installed, signed in, version, link to setup help).
- **Schedule**: time of the daily fetch (default 06:00, local time), start at Windows sign-in (default on), open the inbox in the browser at sign-in (default off, needs start at sign-in), Windows notifications on or off (default on), and when the last fetch ran and whether it succeeded.
- **Repositories**: repository scope and keep-reviewed setting (User Story 2), the list of every accessible repository to hide or select from, and the **repos folder** (a folder path on this machine; the app checks that it exists and is writable, and lists which repositories in my inbox already have a clone there and which would be cloned on first use).

**Why this priority**: Everything configurable lives here (D10), and the inbox empty states link into it. The inbox works with defaults before Setup is touched, so it is not P1.

**Independent Test**: Open each section with recorded GitHub responses and with stubbed local tools, change each setting, reload, and check that the values persisted and statuses are correct for connected, missing and failing cases. Delivers a configurable app.

**Acceptance Scenarios**:

1. **Given** a valid token, **When** I open Connections, **Then** GitHub shows connected, my account name and the scopes the token has, and flags a missing required scope (`repo` or `read:org`) by name, and flags any additional scope as more access than the app needs.
2. **Given** no token or a rejected token, **When** I open Connections, **Then** GitHub shows not connected with the steps to create a classic token with the two scopes and where to put it (a server-side file, never a browser field), and the page never shows the token value.
3. **Given** `gh` is installed and signed in, **When** I open Connections, **Then** Git shows that its credentials are ready and that read access to GitHub works (push access cannot be proven without writing, so it is stated as checked when first used); when not, it says what is missing and how to fix it. Copilot CLI shows installed and its version, and the signed-in account when Copilot CLI's own non-secret record of it is present, otherwise that sign-in could not be verified without starting a run, with a link to setup help.
4. **Given** the Schedule section, **When** I change the fetch time, **Then** the next scheduled fetch uses the new time and the page shows when it will next run.
5. **Given** the repos folder, **When** I enter a path, **Then** the app says whether it exists and is writable, and lists inbox repositories as "clone found" or "would be cloned on first use"; an invalid path is rejected with a plain reason and the old value is kept.
6. **Given** any setting I changed, **When** I restart the app, **Then** the setting is unchanged.
7. **Given** the GitHub connection is missing, **When** I open the inbox, **Then** its empty state links straight to Setup, Connections (and, when nothing is shown because of the repository scope, to Setup, Repositories).

---

### User Story 6 - Honest inbox states with real data (Priority: P3)

As the developer, every non-default inbox state from feature 002 now reflects reality: loading while a first fetch runs, not connected, nothing open, all repositories hidden or none selected, no filter match, and fetch failed (token rejected, rate limit, no network). Each says why and offers the next step. When a fetch fails, the last good data stays visible with a clear "out of date" notice instead of an empty page.

**Why this priority**: The states were designed in 002; this story wires them to real conditions. The inbox is already usable in the happy path without it.

**Independent Test**: Force each condition with recorded responses and stubbed failures and check the state shown, its text, its next step and that no raw error text or token appears. Delivers trustworthy failure behaviour.

**Acceptance Scenarios**:

1. **Given** no token, **When** I open the home page, **Then** the not-connected state links to Setup, Connections.
2. **Given** a connected account with no open PRs in either list, **When** I open the inbox, **Then** it shows the "nothing open" state.
3. **Given** all repositories hidden or none selected, **When** I open the inbox, **Then** it shows that state with a link to Setup, Repositories.
4. **Given** filters that match nothing, **When** the list is empty, **Then** it says no PR matches and offers to clear the filters.
5. **Given** the first fetch is running and nothing is stored yet, **When** I open the inbox, **Then** it shows the loading state without layout shift when rows arrive.
6. **Given** a fetch fails after earlier successful fetches, **When** I open the inbox, **Then** the previous rows stay visible, marked with when they were fetched and that the latest fetch failed, with a retry action.
7. **Given** GitHub's rate limit is reached, **When** a fetch is refused, **Then** the inbox says so, says when it can be retried, and does not retry in a loop.

### Edge Cases

- Token present but expired, revoked or lacking required scopes: reported as a connection problem with the specific cause, never a blank inbox.
- Token valid but an organisation requires extra authorisation for it: PRs from that organisation are missing; Connections says some organisations need authorisation instead of silently omitting them.
- A user with hundreds of open PRs: all are fetched (not only the first page) and shown; the fetch keeps within GitHub limits.
- A user whose token can access hundreds of repositories: the full list is fetched across all pages and stays searchable and grouped, so the Repositories section remains usable.
- A PR is merged, closed or loses my review request between fetches: it leaves the lists at the next fetch.
- Part of the data cannot be fetched (for example an organisation that requires extra authorisation for the token): the inbox shows what succeeded and names the organisations or repositories that could not be fetched, wherever GitHub says which.
- Daily fetch and manual Refresh overlap: only one fetch runs; the second request joins or is ignored, never duplicates rows.
- Time zone or daylight saving change: the fetch still runs once per day at the configured local time.
- Computer wakes after several missed fetch times: one catch-up fetch, one notification at most.
- Local database not running when the app opens: the inbox says so with a way to recover; no stack trace or connection string is shown.
- Very long titles, repository names, branch names and large counts: truncated and compacted as in feature 002, full value on hover, focus and for assistive technology.
- Draft PR that is also awaiting my review, or also has new changes since my review: all labels fit and stay legible.
- Free text from GitHub (PR titles, branch names, repository names) containing markup or control characters: shown as plain text, never interpreted.
- Browser closed: scheduled fetching and notifications continue because they do not need a browser.
- Fresh install with no data and no network: the inbox shows not connected or fetch failed, not a spinner forever.

## Experience & Feel *(mandatory)*

- **Audience**: The same developer/QA engineer as in feature 002, who opens the inbox several times a day between other work and expects it to be ready already.
- **Intended emotional tone**: Calm and trustworthy: the inbox is just there each morning, says plainly how fresh it is, and never alarms. Errors are explained in plain words with one next step. Status is conveyed by words and markers, never by color alone.
- **Reference sites**: None. The screens reuse the locked design system from feature 002 (`design.md`) without changing any token; the Setup page follows the same density and tone as the inbox.

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

- **Write actions**: None to GitHub or git. The app writes only to its own local database (settings and fetched PR state). No commit, push, review, comment, reply or resolve exists in this feature.
- **Preview shown before each write**: N/A for GitHub or git. Setting changes are applied by the user's explicit save or toggle on the Setup page.
- **AI proposals**: None. No AI run starts, and no scheduled action does anything beyond reading and notifying (Constitution XI; product decision D8).
- **Audit log entry**: None required, since nothing is written to GitHub or git. Fetch time and result are kept locally and shown in Schedule.
- **Copilot CLI scope**: The Connections section only checks that Copilot CLI is installed and which version it is, and reads the signed-in account name from Copilot CLI's own non-secret record when present, using no prompt and no repository content. Any such local command is run non-interactively with a timeout and an argument array; no tool access is granted and no worktree is involved.
- **Untrusted input**: PR titles, branch names, repository names, author names and the repos-folder path are untrusted. They are shown as plain text and never passed to a command as a string to interpolate. The repos-folder path is validated before use.
- **GitHub scopes needed**: `repo` (read the user's pull requests, reviews, threads and CI status) and `read:org` (see review requests sent to the user's teams). Nothing else (Constitution XIII). The token stays server side and never reaches the browser, the database, the repository, logs, notifications or error messages.
- **Failure handling**: Rejected or expired token, missing scope, rate limit, partial repository failure, no network and an unavailable database each have a plain-words message and a next step; rate-limited fetches are not retried in a loop; the last good data stays visible.

## Requirements *(mandatory)*

### Functional Requirements

**GitHub connection**

- **FR-001**: The app MUST read the GitHub token on the server side only, from the gitignored environment file already established for secrets, and MUST NOT accept, display, store or transmit the token through the browser, the database, logs, notifications, error messages or the repository.
- **FR-002**: The app MUST determine the connection status (connected, not connected, token rejected, missing required scope, extra scope present, organisation authorisation needed) and the connected account name, and show it in Setup, Connections.
- **FR-003**: When not connected, Connections MUST explain how to create a classic token with only `repo` and `read:org` and where to place it, without showing any token value.
- **FR-004**: Connections MUST show whether Git credentials through `gh` are ready and read access works (push access cannot be proven without writing; it is stated as verified when first used), and whether Copilot CLI is installed, its version and, when its own non-secret record shows it, the signed-in account, each with a plain-words fix when not (read-only checks, no AI run, no prompt).

**PR inbox data**

- **FR-005**: The app MUST obtain **My PRs** as the open PRs I authored, and **Awaiting my review** as the open PRs where my review, or a team I belong to, is requested or that are assigned to me (and not authored by me), plus, when **Keep reviewed PRs with new changes** is on (default on), PRs I already reviewed that received commits after my last review, labelled **New changes since my review**.
- **FR-006**: Each row MUST show the fields in product brief 6.1 for its tab: repository, PR number and title, author (review list), branch, draft state, CI status, review state (approved, changes requested, pending), unresolved thread count (My PRs) or files changed and lines added and removed (review list), and last updated time. The **new since I last opened** badge is not part of this feature (feature 004); rows show no new badge.
- **FR-007**: Draft PRs MUST show a **Draft** label, and the hide-drafts control MUST remove them from view.
- **FR-008**: Filter by repository, search by title or number and sort by last updated MUST work on real data; the default order is last updated, newest first.
- **FR-009**: Each row MUST offer "open on GitHub", which opens the PR in the browser. "Open in app" MUST remain present but inactive, with a short "not available yet" notice, until feature 004.
- **FR-010**: The fetched state of every PR in both lists MUST be stored locally, so the inbox opens instantly from the last fetch, with no network, and always shows when data was last fetched.
- **FR-011**: A fetch MUST retrieve every matching PR across all result pages, MUST replace the stored lists atomically (a failed fetch leaves the previous data intact), and MUST report the organisations or repositories that could not be fetched, wherever GitHub says which, while keeping what succeeded.
- **FR-012**: A fetch (scheduled or manual) MUST be read-only toward GitHub, MUST NOT start any AI run, and MUST be limited to one running fetch at a time.
- **FR-013**: The home page MUST show real data only; the sample data and its marker from feature 002 MUST no longer appear on the home page. Sample data MAY remain available to tests and to the direct state addresses defined in 002.
- **FR-014**: The inbox MUST have a **Refresh** button that starts a fetch on demand, shows that a fetch is running, and updates rows and last-fetched time on completion.

**Repository scope**

- **FR-015**: The repository scope MUST be a setting with two modes: **All, except hidden** (default) and **Only selected**. In the first, every repository where I author a PR or am asked to review is shown except those I hid; in the second, only PRs in selected repositories, or in repositories of selected organisations, are shown, including review requests.
- **FR-016**: The scope, the hidden list, the selected list and the keep-reviewed setting MUST persist across restarts and take effect on the inbox at once from the stored data, without a new fetch. Every fetch therefore retrieves all PRs involving me, and the scope only decides which are shown and counted for notifications.
- **FR-017**: The Repositories section MUST list every repository the token can access, grouped by organisation or owner and searchable, and let me hide or select repositories and organisations from that list, or by typing a name. The list MUST be refreshed by each fetch and MUST NOT depend on the scope setting or on which PRs were fetched, so it is complete in both modes; it keeps the last known list when a fetch fails.
- **FR-018**: The repos folder setting MUST be a folder path on this machine; the app MUST check that the folder exists and is writable, MUST reject invalid paths with a plain reason, and MUST list which inbox repositories already have a clone in it and which would be cloned on first use. This feature clones nothing and runs no git command that changes anything.

**Schedule, background and notification**

- **FR-019**: The app MUST fetch both lists daily at a configurable local time (default 06:00) without any window open; if the machine was off or asleep at that time, it MUST fetch once as soon as the app is running again.
- **FR-020**: After the daily fetch, when notifications are on (default on) and something is new compared with the previous fetch (review requests, new comments or new reviews on my PRs), the app MUST show one Windows notification with counts only (no titles, repository names, comment text or names); clicking it MUST open the inbox. It MUST NOT notify when nothing is new, MUST NOT notify after the first-ever successful fetch (which only records the baseline), and MUST show at most one notification per fetch.
- **FR-021**: The Schedule section MUST show and change the fetch time, start at Windows sign-in (default on), open the inbox in the browser at sign-in (default off; available only while start at sign-in is on) and notifications on or off, MUST show when the last fetch ran and whether it succeeded (with the reason if not), and when the next one will run.
- **FR-022**: With start at sign-in on, the app and its local database MUST be running in the background within one minute of Windows sign-in with no window opened; with it off, nothing starts; no second copy of the app may run. Only when open-in-browser is also on MUST the inbox open in the default browser, once per sign-in, after the app is ready.
- **FR-023**: If the local database or the app's background service is not running, the UI MUST say what is not running and how to start it, without exposing connection strings or stack traces.

**Setup page and states**

- **FR-024**: A single **Setup** page MUST exist with a side navigation and the three sections Connections, Schedule and Repositories; sections for later features appear only when those features exist.
- **FR-025**: Every inbox empty or error state MUST explain the cause and offer the next step, linking straight to the missing Setup section (not connected, none selected or all hidden); the states defined in feature 002 are reused. The repos folder is not needed by the inbox in this feature, so no inbox state depends on it.
- **FR-026**: When a fetch fails and earlier data exists, the previous rows MUST stay visible with the time of the last good fetch and a clear failed-fetch notice and retry action; rate limiting MUST show when retry is possible and MUST NOT cause automatic retry loops.
- **FR-027**: Text that comes from GitHub (titles, branch names, repository names, author names) MUST be rendered as plain text only.

**Quality and constraints**

- **FR-028**: All GitHub access MUST go through the single GitHub integration module, covered by contract tests against recorded fixtures; end-to-end tests MUST NOT reach the real GitHub API (Constitution XIV).
- **FR-029**: The new screens (Setup and its three sections, and the inbox with real data in each state) MUST use only the locked design system without changing any token or `design.md` (SC-009 of feature 002), MUST meet WCAG 2.2 AA in both themes with full keyboard operation, MUST work at 375, 768 and 1280 px without horizontal page scrolling, MUST pass the Hallmark gate with zero FAIL, and MUST meet the performance budget (LCP < 2.5 s, CLS < 0.1, INP < 200 ms).
- **FR-030**: Visual baselines MUST cover the Setup page sections and the real-data inbox states at 375, 768 and 1280 px in both themes where the theme changes the screen.
- **FR-031**: Schema changes MUST be made only through versioned migrations with a documented schema (Constitution XIII).
- **FR-032**: The app, including its background service, MUST be reachable only from the machine it runs on, since it holds the GitHub token and the user's settings (Constitution XIII).

### Key Entities

- **Connection status**: The result of checking the GitHub token, Git credentials and Copilot CLI: state, account, scopes, plain-words reason. Never contains the token.
- **Inbox setting**: A user setting: repository scope mode, hidden repositories, selected repositories and organisations, keep-reviewed flag, repos folder, fetch time, start at sign-in, open inbox in the browser at sign-in, notifications on or off.
- **Fetched PR**: The stored state of one PR from the last fetch: list(s) it belongs to, repository, number, title, author, branch, draft flag, CI status, review state, unresolved thread count, files changed, lines added and removed, last updated, new-changes-since-my-review flag.
- **Fetch run**: One fetch attempt: trigger (scheduled, catch-up, manual), start and end time, result (success, partial, failed), reason, per-repository failures, counts of new items for the notification.
- **Repository entry**: A repository the token can access, with its organisation or owner, its hidden or selected state, the number of my open PRs in it, and its clone status in the repos folder.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After one successful fetch, opening the home page shows the stored lists in under 1 second, with no network, and always shows the last-fetched time.
- **SC-002**: A manual Refresh for an account with up to 100 open PRs completes in under 30 seconds and shows exactly the PRs in the recorded data, with none missing or duplicated.
- **SC-003**: With the machine signed in and the setting on, the 06:00 fetch completes without any window opened, and a missed fetch is caught up with one fetch within 2 minutes of the app running again.
- **SC-004**: 0 write requests to GitHub and 0 AI runs occur during any fetch, verified in tests.
- **SC-005**: 0 occurrences of the token in the browser, the database, logs, notifications, error messages and the repository, verified by automated checks.
- **SC-006**: Every failure condition listed in User Story 6 and the edge cases shows a plain-words message with a next step and never a blank page, a raw error or a stack trace.
- **SC-007**: A notification, when shown, contains counts only and appears at most once per fetch; with nothing new or notifications off it never appears.
- **SC-008**: A first-time user with a token ready reaches a populated inbox in under 5 minutes using only the in-app instructions.
- **SC-009**: The Hallmark gate reports 0 FAIL and 0 unwaived REFLEX, the accessibility check reports 0 violations in both themes, and the performance budget is met for the Setup page and every inbox state at all three widths.
- **SC-010**: Feature 004 can add PR detail and the **new** badge without changing any token or `design.md`, verified at the end of 004.

## Assumptions

- Feature 002's inbox, its states and the single Hairline wrapper are reused as they are; this feature replaces sample data with real data on the home page and adds the Setup page.
- The token is provided only through a server-side environment file (decision D1). There is no form to enter the token in the browser, so Connections explains how to set it up and reports its status.
- Git and Copilot CLI checks are read-only status checks. Cloning, worktrees and AI runs belong to features 005 to 008; the repos folder is only validated here.
- The "new since I last opened" badge and the PR detail views belong to feature 004. The notification counts "new" by comparing a fetch with the previous fetch, not with when the PR was last opened.
- Quick check commands per repository, rule sets, models and the Defaults section are out of scope (features 006 to 008); the Setup navigation shows only the three delivered sections.
- Fetch tests and end-to-end tests run against recorded GitHub responses, never the real API (Constitution XIV).
- Starting the app and local database at Windows sign-in targets Windows only, the platform of the product brief; other platforms keep working through manual start.
- Changing the scope or the keep-reviewed setting needs no fetch: every fetch stores all PRs involving me, and the settings only filter what is shown and counted.
- "Windows notification" means a standard system notification; its exact appearance follows the operating system.
- A single local user; no accounts and no multi-user behavior.
- The existing project infrastructure from feature 001 (local database via Podman and Drizzle migrations, the GitHub integration module skeleton, the quality pipeline) is reused and extended, not replaced.
