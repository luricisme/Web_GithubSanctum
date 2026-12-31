---

description: "Task list for Feature 014: Desktop app"
---

# Tasks: Desktop app

**Input**: Design documents from `/specs/014-desktop-app/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (desktop-shell, keys-ui, packaging), quickstart.md

**Tests**: REQUIRED by the constitution (VIII). Within a story, write the tests first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story: US1, US2 and US3 (P1), US4 and US5 (P2), US6 (P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1 to US6)
- T069 to T072 were added after `/speckit-analyze`; they stand in the phase where they are due, so the other numbers did not change.
- Paths are from the repository root. The shell lives in `desktop/`, the web app in `src/`.

## Rules for every task

- Code, comments, interface text, commit messages and documents are in English.
- No real key, account or repository name anywhere. Test keys are readable fakes such as `fixture-key-github`, never token-shaped strings.
- `desktop/**` and `src/**` do not import each other, except that `desktop/` may import `src/lib/desktop/`.
- PostgreSQL programs are started with argument arrays, only from the app's own folder and only for the app's own data folder. Never find or stop `postgres.exe` by name.
- The user's own PostgreSQL service, the `web_githubsanctum_db_1` container and `%LOCALAPPDATA%\GithubSanctum` are not touched by tests. Tests use temporary folders.

---

## Phase 1: Setup

- [X] T001 Add exact-version development dependencies `electron`, `electron-builder`, `esbuild` and `@embedded-postgres/windows-x64` 17.12.0-beta.19 to `package.json`; make the PostgreSQL package an `optionalDependencies` entry, so that `npm ci` still works on the Linux CI jobs; run `npm run lockfile:check`
- [X] T002 Create `desktop/tsconfig.json` (strict, Node types) and `desktop/build.mjs` (esbuild: bundles `desktop/main.ts` to one CommonJS file with `electron` external, copies `desktop/server-entry.js`); extend `npm run typecheck` and `eslint.config.mjs` to cover `desktop/` and to refuse imports between `desktop/` and `src/` except that `desktop/` may import `src/lib/desktop/`; add the cases to `tests/unit/eslint-boundary.test.ts`
- [X] T003 [P] In `next.config.ts` set `output: "standalone"` and `outputFileTracingRoot` only when `SANCTUM_DESKTOP_BUILD=1`, so `next start`, the fixture stack and CI build as today

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: settle the two open risks of plan.md first (the bridge, the install time), then the parts every story uses.

- [X] T004 Create `src/lib/desktop/messages.ts`: Zod schemas and types of every message in contracts/desktop-shell.md "Bridge", and of the key set in data-model.md "Saved key set". Move `TOKEN_VARIABLES` from `src/server/exec.ts` to `src/lib/desktop/scrubbed-names.ts`, unchanged, and import it in `exec.ts`
- [X] T005 Create `desktop/server-entry.js` (waits for `init` on `process.parentPort`, sets `globalThis[Symbol.for("githubsanctum.desktop")]`, then loads `server.js`) and `src/lib/desktop/bridge.ts` (reads that object: `isDesktop()`, `databaseUrl()`, `keys()`, `session()`, `send()`, which waits for the matching answer and times out after 10 s)
- [X] T006 **Risk check**: with a throwaway Electron script outside the repository, start the standalone build through `desktop/server-entry.js` and prove that a page, a server action, `src/instrumentation.ts` and `src/proxy.ts` all see the same bridge object, and that the values are in neither `process.env` nor the arguments. Record the result as R11 in `specs/014-desktop-app/research.md`. If `src/proxy.ts` does not see it, change the session check in contracts/desktop-shell.md before going on
- [X] T007 **Risk check**: measure the silent install time again with only the runtime files, then with the server's `node_modules` bundled into fewer files, with and without compression; repeat each measurement once. Record the numbers under R8 in `specs/014-desktop-app/research.md` and pick the layout for T022. If the best is over 2 minutes, stop and ask the user to decide on SC-001
- [X] T008 [P] Add `tests/unit/desktop/bridge.test.ts`: messages are validated both ways, an unknown message is refused, a missing answer times out, and `isDesktop()` is false without the bridge
- [X] T009 [P] Add `tests/unit/desktop/keys-file.test.ts` for `desktop/keys.ts` with a stand-in for encryption: round trip; written through `keys.bin.part` and a rename; no readable key in the file; encryption unavailable refuses and leaves the old file; an unreadable file is reported as such and not overwritten
- [X] T010 Create `desktop/keys.ts` (data-model.md "Saved key set") on Electron's asynchronous `safeStorage` calls, with encryption passed in so the tests need no Electron
- [X] T011 [P] Extend `tests/unit/env.test.ts`: with the bridge present, `getGithubToken`, `getJiraCredentials` and `getZephyrCredentials` answer from it and ignore `.env` and environment variables; without it they behave exactly as today. The same for the database address from `getEnv()`, and `childEnv()` has neither it nor the password
- [X] T012 Give `src/lib/env.ts` the bridge (`src/lib/desktop/bridge.ts`) as its source for the keys and the database address in the desktop app and skip `process.loadEnvFile()` there (FR-021); callers do not change
- [X] T013 Add a simulated bridge for the fixture stack in `src/lib/desktop/bridge.ts`: keys held in memory, no session value (so `src/proxy.ts` checks nothing) and the stack's own database address, switched on by a file `tests/support/fixture-desktop.override.json` (same mechanism as `fixture-jira.override.json`, added to `.gitignore`), honoured only while `SANCTUM_BACKGROUND=off`; add the helper to `tests/e2e/helpers/stack.ts`

**Checkpoint**: keys reach the web app through the bridge, both risks are settled, and the web version behaves as before.

---

## Phase 3: User Story 1 - Install and open (Priority: P1) 🎯 MVP

**Goal**: one installer; the app opens in its own window with its own database in the folder chosen while installing.

**Independent Test**: on a machine without the project's tools, install, open, and see the app with a database in the chosen folder.

### Tests for User Story 1

- [X] T014 [P] [US1] Add `tests/unit/desktop/data-folder.test.ts`: `location.txt` is read as UTF-16LE with Vietnamese letters; missing file gives the default; a named folder that is missing is reported and never created; the access command is an argument array with the user's SID and SYSTEM only
- [X] T015 [P] [US1] Add `tests/unit/desktop/start-order.test.ts` against fakes: the order of contracts/desktop-shell.md "Start", a leftover `postmaster.pid` is stopped first, and a failure in each step ends in the error message with nothing else started
- [X] T016 [P] [US1] Add `tests/unit/desktop/navigation.test.ts` for a pure `decide(url, appOrigin)`: own origin stays, `https:` goes to the browser, `file:`, `javascript:`, other `http:` and look-alike hosts are refused (FR-026)
- [X] T069 [P] [US1] Add `tests/unit/desktop/quit.test.ts` against fakes: every row of contracts/desktop-shell.md "Quit from outside"; the server stops before PostgreSQL; `--quit` never starts anything and never creates a missing data folder
- [X] T017 [P] [US1] Extend `tests/unit/proxy.test.ts`: in the desktop app a request without the session header, or with a wrong one, is refused with 421; the comparison is constant-time; outside the desktop app nothing changes

### Implementation for User Story 1

- [X] T018 [P] [US1] Create `desktop/data-folder.ts`: read and write `location.txt`, default folder, access rights through the absolute path of `icacls.exe`, and the "data of this app" test
- [X] T019 [US1] Create `desktop/postgres.ts`: create the cluster (`database-password` written first and given to `initdb` as its password file, `scram-sha-256` for every connection, UTF-8, C locale), start and stop with `pg_ctl` on a free loopback port, stop a leftover server, create the database, run the migrations in `drizzle/`; stop with a message when `pgdata` exists without `database-password` (data-model.md)
- [X] T020 [US1] Create `desktop/main.ts`, `desktop/window.ts` and `desktop/starting.html`: the Chromium profile at its fixed place, single-instance lock, the starting page, Windows message boxes for errors and for "data folder not found" (Try again, Choose folder, Quit), the server as a utility process with the full environment minus the names in `src/lib/desktop/scrubbed-names.ts`, the window settings and the session header of contracts/desktop-shell.md, and `app.log` with rotation. Let `desktop/build.mjs` copy the built stylesheet and fonts for `starting.html` as described there
- [X] T070 [US1] Create `desktop/quit.ts`: the clean stop used by every way of quitting, and `--quit` with its exit codes (contracts/desktop-shell.md "Quit from outside")
- [X] T021 [US1] Add the session check to `src/proxy.ts`
- [X] T022 [US1] Create `scripts/desktop-build.ts` and the script `desktop:build`: collect the parts listed in contracts/packaging.md in the layout chosen in T007, leave out `.env*` files, which `next build` puts into the standalone folder, copy the C++ runtime files, and fail when a file other than the listed parts is in the server's folder, a relative path is over 185 characters, or a database cannot be created, migrated and stopped with the PostgreSQL files that are left
- [X] T023 [US1] Create `desktop/installer.nsh` and the electron-builder configuration in `desktop/builder.json`: current user only, fixed installation folder, the data folder step with every row of the table in contracts/packaging.md, `/DATADIR=`, `location.txt`, the total path length check, and `customCheckAppRunning` for installer and uninstaller (contracts/packaging.md "While the app is running"; needs T070), `useZip` and `customRemoveFiles` (research R8). Give the step its own heading; in the trial it kept the previous page's
- [X] T024 [US1] Create `scripts/desktop-smoke.ts` and the script `desktop:smoke`: a data folder with accented letters is refused; silent install with a data folder with spaces, compare the installed file list with the packed one, start, check the first page, quit, check that no process from the installation folder is left (SC-006), start again within 10 s (SC-002), uninstall while the app is running, check that `postgres.log` ends with a normal shutdown and the data folder is still there; then break the installed app by deleting one of its files and check that installing over it works; then uninstall, delete the data folder, install with another `/DATADIR=` and check that the app starts with a new database there; and check that an installation whose data folder is missing starts no database and creates no folder
- [ ] T025 [US1] Add the job `desktop` on `windows-latest` to `.github/workflows/ci.yml` (build, smoke, keep the installer as an artifact) and add it to `needs` of `ci-gate`; run it on the branch

### Page quality gates for User Story 1 (constitution IV, VI, VII, VIII)

- [X] T071 [US1] Run the Hallmark gate on the built `starting.html` from `scripts/sloplint-gate.mjs`, after `desktop/build.mjs`: zero FAIL, each REFLEX fixed or waived with a reason
- [X] T072 [US1] Add `tests/e2e/starting.spec.ts` for the built `starting.html`: axe, both themes, 375, 768 and 1280 px, reduced motion, the app's fonts are really used, and visual baselines; review each image

**Checkpoint**: the app installs and opens. Without keys it shows the normal "not connected" inbox.

---

## Phase 4: User Story 2 - Enter my keys on first start (Priority: P1)

**Goal**: the first start asks for GitHub, and optionally Jira and Zephyr, checks them and leads to the inbox.

**Independent Test**: with no keys, open the app, save a valid GitHub key, skip the rest, and see the inbox load without a restart.

### Tests for User Story 2

- [X] T026 [P] [US2] Add `tests/unit/keys/schema.test.ts` for `src/lib/keys/schema.ts`: all-or-none per service, trimming, `https` address, and errors that name the field and never repeat a value
- [X] T027 [P] [US2] Add `tests/unit/keys/messages.test.ts`: one case per sentence in contracts/keys-ui.md
- [X] T028 [P] [US2] Add `tests/contract/keys-check.test.ts` against the GitHub and Jira fixture servers: accepted, rejected, fine-grained, missing permission, extra permission, unreachable; only read requests are sent; only an accepted key reaches `saveKeys`
- [X] T029 [P] [US2] Add `tests/e2e/welcome.spec.ts` with the simulated bridge: story 2 scenarios 1 to 5, secret fields empty after every answer, focus on the first wrong field, and no submitted key in any response body

### Implementation for User Story 2

- [X] T030 [P] [US2] Create `src/lib/keys/schema.ts` and `src/lib/keys/messages.ts`
- [X] T031 [US2] Let `checkGithub` in `src/server/connections/github.ts` and `checkJira` in `src/server/connections/jira.ts` take a candidate key, through the existing GitHub and Jira modules
- [X] T032 [US2] Create `src/server/keys.ts`: check, then save through the bridge, then update the server's copy only after `ok`; the first-start row in `app_meta`
- [X] T033 [US2] Create `src/app/welcome/actions.ts` (`saveKeys`, `finishWelcome`); an action answers "not available" outside the desktop app and logs only a fixed name on failure
- [X] T034 [US2] Create `src/components/sections/keys/KeyForm.tsx` from the project's `Input`, `Label`, `Button` and `StatusNote`, with the short instructions for creating each key (reuse the text of `TokenSteps` and `JiraSteps`, without the `.env` steps)
- [X] T035 [US2] Create `src/app/welcome/page.tsx`; outside the desktop app it redirects to `/`
- [X] T036 [US2] In `desktop/main.ts` open `/welcome` while the first-start row is absent, otherwise `/`
- [X] T037 [US2] Extend `scripts/desktop-smoke.ts`: save a key against the fixture GitHub server, restart, and confirm it is still connected and `/welcome` does not come back

### Page quality gates for User Story 2 (constitution IV, VI, VII, VIII)

- [X] T038 [US2] Add `/welcome` to `scripts/sloplint-gate.mjs` and `lighthouserc.json` (simulated bridge on); run the Hallmark gate: zero FAIL, each REFLEX fixed or waived with a reason
- [X] T039 [US2] Add `/welcome` to `tests/e2e/a11y.spec.ts` and `tests/e2e/responsive.spec.ts` (both themes, 375, 768 and 1280 px)
- [X] T040 [US2] Add visual baselines of `/welcome` (empty, one error, GitHub saved) with `npm run test:visual:update` and review each image

**Checkpoint**: a new user gets from the installer to their inbox.

---

## Phase 5: User Story 3 - Change my keys in Setup (Priority: P1)

**Goal**: add, replace and remove each key in Setup, Connections.

**Independent Test**: replace a saved key and see the new account; remove it and see "Not connected".

### Tests for User Story 3

- [X] T041 [P] [US3] Add `tests/unit/keys/server.test.ts` for `src/server/keys.ts`: a refused replacement or a failed save keeps the old key in use; removing clears it at once; removing Jira leaves Zephyr stored but unused
- [X] T042 [P] [US3] Add `tests/e2e/setup-keys.spec.ts` with the simulated bridge: story 3 scenarios 1 to 5, the removal dialog, Zephyr locked until Jira is saved, and drafts, rules and settings unchanged after a removal
- [X] T043 [P] [US3] Add `tests/integration/key-leak.test.ts` (pattern of `tests/integration/token-leak.test.ts`): after saving fake keys, none is found in any table, the captured log output, any answer to the window or `childEnv()` (SC-004); page HTML is searched by `tests/e2e/setup-keys.spec.ts`

### Implementation for User Story 3

- [X] T044 [US3] Add `removeKeys` to `src/server/keys.ts` and to `src/app/setup/connections/key-actions.ts`, together with `openDataFolder`
- [X] T045 [US3] Extend `KeyForm.tsx` with the saved state, **Replace**, and **Remove** with a confirmation `Dialog`
- [X] T046 [US3] In `src/app/setup/connections/page.tsx` show the forms, a Zephyr row and the data folder row with **Open folder** in the desktop app; keep the `.env` steps otherwise
- [X] T047 [US3] Give the messages in `src/lib/connections/github-status.ts`, `src/lib/issues/status.ts`, `src/lib/inbox/messages.ts`, `src/components/sections/inbox/InboxState.tsx` and `src/components/sections/setup/ServiceDownHelp.tsx` a desktop wording that points to the action in the app (FR-022); add a test that no page in desktop mode mentions `.env`, Podman, `npm` or restarting the app

### Page quality gates for User Story 3

- [X] T048 [US3] Run the Hallmark gate, axe and the responsive checks for `/setup/connections` in desktop mode (`scripts/sloplint-gate.mjs`, `tests/e2e/a11y.spec.ts`, `tests/e2e/responsive.spec.ts`)
- [X] T049 [US3] Add visual baselines of `/setup/connections` in desktop mode (nothing saved, all saved) in `tests/e2e/visual-setup-states.spec.ts` and review each image

**Checkpoint**: all P1 stories work. This is the first version worth giving to a colleague.

---

## Phase 6: User Story 4 - My data survives updates (Priority: P2)

**Goal**: installing a newer version keeps data and keys, with a backup first.

**Independent Test**: update a build with data to one with an extra migration and find everything unchanged.

- [ ] T050 [P] [US4] Add `tests/unit/desktop/migration-state.test.ts`: the four rows of data-model.md "Migration state"; a failed backup starts no migration; a copy left as `.part` is not counted as a backup; the sixth backup removes the oldest
- [ ] T051 [US4] Add to `desktop/postgres.ts` the comparison with the shipped journal, the stopped-database copy into `backups/`, the limit of five, and the refusal of newer data (FR-008, FR-009)
- [ ] T052 [US4] Extend `scripts/desktop-smoke.ts`: save data and a key, install a second build with a higher version and one extra test-only migration over it while the app is running, and check that the first build stopped cleanly (`postgres.log`), the data folder was not asked for, one backup exists, and data and key are unchanged (SC-005); then start the older build on that data and see it refuse. The extra migration is made in the staging folder, never in `drizzle/`
- [ ] T053 [US4] Write "Restore a backup" and "Remove your data" for the desktop app in `README.md`

**Checkpoint**: updates are safe.

---

## Phase 7: User Story 5 - Keeps working in the background (Priority: P2)

**Goal**: closing the window keeps the daily fetch; Quit stops everything.

**Independent Test**: close the window, let a scheduled fetch run and click its notification; then quit and find no process left.

- [ ] T054 [P] [US5] Extend `tests/unit/notifier.test.ts` and `tests/unit/autostart.test.ts` with the desktop forms: the notification goes through the bridge with counts only; the registered command is the quoted app path, with `--background` unless the window should open
- [ ] T055 [P] [US5] Add `tests/integration/busy.test.ts` for a `busySentences()` in `src/server/runs/`: running review and resolve runs and a push are named, finished ones are not. Extend `tests/unit/desktop/quit.test.ts`: when the user keeps the app running, `--quit` answers 1 and nothing is stopped
- [ ] T056 [US5] Create `desktop/tray.ts` and extend `desktop/main.ts`: hide on close with a one-time notice, **Open** and **Quit**, the question when something is running (also for `--quit`), `--background`, and a clean stop when Windows signs out or shuts down
- [ ] T057 [US5] Add the desktop forms to `src/server/notifier.ts` and `src/server/autostart.ts`, and create `src/server/desktop.ts`, which answers `busy?` and is registered from `src/instrumentation.ts`. Until then `autostartSupported()` answers false in the desktop app, because the script it would register is not shipped; take that condition out here, and give installations from before it the sign-in default as well
- [ ] T058 [US5] Change the text of the second switch in `src/components/sections/setup/SignInControls.tsx` in the desktop app to "Open the window at sign-in", and add the state to `tests/e2e/setup-schedule-signin.spec.ts`
- [ ] T059 [US5] Run the Hallmark gate, axe and a visual baseline for `/setup/schedule` in desktop mode

**Checkpoint**: the behaviour of feature 003 is back in the desktop app.

---

## Phase 8: User Story 6 - Bring over my existing data (Priority: P3)

**Goal**: move a v0.1.0 database into the desktop app once.

**Independent Test**: import a dump of made-up v0.1.0 data and find the same rule sets, drafts and activity.

- [ ] T060 [P] [US6] Add `tests/unit/desktop/import.test.ts`: only the first and last `\restrict` lines are removed, not the same text inside a value; a dump that uses `COPY` is refused with the right command; a database that has data is refused
- [ ] T061 [US6] Create `desktop/import.ts` for `--import=` (contracts/desktop-shell.md "Import"): one transaction, then a new connection, then the migrations
- [ ] T062 [US6] Extend `scripts/desktop-smoke.ts` with an import of `tests/fixtures/desktop/v0.1.0.sql` (made-up data, with Vietnamese and multi-line text) and add the steps to `README.md`

---

## Phase 9: Polish & Cross-Cutting Concerns

- [ ] T063 Rewrite `README.md` for two readers: people who install the app (what Windows may warn about, the keys, where the data is, that Git and Copilot CLI are separate) and developers (today's setup); update the comments in `.env.example` to say it is for development only
- [ ] T064 [P] Remove the "Planned" note in `docs/product.md` 6.0 and correct D26 if anything was built differently
- [ ] T065 [P] Remove the README and `.env.example` follow-up from the Sync Impact Report in `.specify/memory/constitution.md`
- [ ] T066 Run every step of `npm run verify`, plus `test:integration` and `test:visual:podman`, and compare with v0.1.0 (SC-007). Run independent suites side by side, but keep `@stateful` on one worker
- [ ] T067 **User**: walk through `specs/014-desktop-app/quickstart.md` "By hand, on a clean machine", with no C++ runtime installed; time SC-001 and SC-003. An agent cannot do this one
- [ ] T068 Set the status in `specs/014-desktop-app/spec.md`, record what T067 found, and prepare the version number and release notes. Publishing the release needs the user's go-ahead

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup** → **Foundational** → everything else. T006 and T007 come before any story, because their results can change the contracts.
- **US1** needs Foundational only. T070 comes before T023.
- **US2** can be built and tested with the simulated bridge without US1. T036 and T037 need US1.
- **US3** needs `KeyForm` and `src/server/keys.ts` from US2.
- **US4**, **US5** and **US6** need US1 and not each other. All three touch `scripts/desktop-smoke.ts` or `desktop/main.ts`, so merge them one at a time.
- **Polish** comes last.

### Within a story

Tests first, then pure code, then code that starts processes or shows pages, then the page gates.

### Parallel example: User Stories 1 and 2

```text
Developer A (US1): T014 to T017 and T069 together, then T018 to T020, T070, T021 to T025, T071, T072
Developer B (US2): T026, T027, T028, T029 together, then T030 to T035
Then together: T036, T037
```

## Implementation Strategy

1. **Risks first**: Phase 1 and 2. Stop if T006 or T007 fails; both can change the design cheaply at that point.
2. **MVP**: US1. It proves the installer on real machines, so run steps 1 to 3 of the by-hand list right after it instead of waiting for T067.
3. **First version to share**: US1, US2 and US3, once US4 is also in. Without US4 the next update could not be installed safely over people's data.
4. **Then** US5 and US6, and the polish phase.

## Requirement coverage

| Requirements | Tasks |
|---|---|
| FR-001 to FR-004 | T020, T022 to T025, T066, T071, T072 |
| FR-005, FR-006, FR-007, FR-010 | T012, T018 to T020, T024, T046 |
| FR-006a to FR-006e | T014, T018, T020, T023, T024, T052 |
| FR-008, FR-009, FR-011 | T024, T050 to T052 |
| FR-011a | T023, T024, T052, T055, T056, T069, T070 |
| FR-012, FR-013 | T029, T033 to T037 |
| FR-014 to FR-018 | T026 to T034, T041 to T046 |
| FR-019 to FR-021 | T009 to T012, T043 |
| FR-022 | T047 |
| FR-023 to FR-025 | T054 to T058 |
| FR-026, FR-027 | T016, T017, T020, T021 |
| FR-028 | T060 to T062 |
