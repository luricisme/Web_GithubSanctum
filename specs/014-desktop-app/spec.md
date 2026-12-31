# Feature Specification: Desktop app

**Feature Branch**: `014-desktop-app`

**Created**: 2026-12-31

**Status**: Draft

**Input**: Feature 014 from docs/product.md: Desktop app. One Windows installer, a database that lives in a data folder the user chooses in the installer (a default in their own profile is shown), and keys (GitHub, optionally Jira and Zephyr) asked for when the app first starts and changeable later in Setup, Connections. Git and Copilot CLI stay separate installs. (6.0, 6.4 Connections, D26)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Install and open (Priority: P1)

A teammate receives one installer file, runs it and opens the app. They install no database, container or developer tool and type no command.

**Why this priority**: Today only someone who can set up containers, a runtime and an environment file can use the app. Everything else depends on this.

**Independent Test**: On a clean Windows machine with none of the project's tools, run the installer, open the app, and see the first-start screen.

**Acceptance Scenarios**:

1. **Given** a clean Windows machine, **When** I run the installer and open the app, **Then** the first-start screen appears and I was asked to install nothing else.
2. **Given** the app opens for the first time, **When** it is ready, **Then** its database exists in the data folder shown by the installer, and starting took no action from me.
3. **Given** the app is already running, **When** I open it again, **Then** the existing window comes to the front and no second copy starts.
4. **Given** the app cannot prepare its database, **When** it opens, **Then** it says what went wrong and where the log is, and no existing data was changed.
5. **Given** I run the installer, **When** I reach the data folder step, **Then** a default folder is already filled in, and I can continue with it or choose another.
6. **Given** I chose a folder that cannot be used, **When** I continue, **Then** the installer says why and I can choose again.
7. **Given** I chose a folder that already holds data of this app, **When** I continue, **Then** the installer says that this data will be used, and it is not overwritten.

---

### User Story 2 - Enter my keys on first start (Priority: P1)

The first time I open the app, it asks for my keys: GitHub, then Jira and Zephyr as optional. It tells me how to create each one, checks it, and takes me to my inbox.

**Why this priority**: Without a GitHub key the app shows nothing, and the current way to supply it (editing a file) does not exist in an installed app.

**Independent Test**: With no keys saved, open the app, enter a valid GitHub key, skip the rest, and see the inbox load.

**Acceptance Scenarios**:

1. **Given** no key is saved, **When** I open the app, **Then** I see the first-start screen with GitHub marked as needed for the inbox and Jira and Zephyr marked as optional.
2. **Given** I entered a valid GitHub key, **When** I save it, **Then** the app shows the connected account, and I can continue to the inbox without restarting.
3. **Given** I entered a key GitHub refuses, of the wrong type, or without a required permission, **When** I save, **Then** nothing is saved and I am told which of these it was and how to fix it.
4. **Given** I do not have a key yet, **When** I choose to skip, **Then** I reach the inbox, which says GitHub is not connected and links to Setup, Connections.
5. **Given** I finished or skipped the first-start screen, **When** I open the app again, **Then** the screen does not come back.

---

### User Story 3 - Change my keys in Setup (Priority: P1)

In Setup, Connections I see which keys are saved, and I can add, replace or remove each one.

**Why this priority**: Keys expire and get revoked; without this the only repair would be reinstalling.

**Independent Test**: With a key saved, replace it with another valid key and see the new account; then remove it and see "Not connected".

**Acceptance Scenarios**:

1. **Given** a saved key, **When** I open Connections, **Then** I see that it is saved and what it connects to, and no part of the key itself.
2. **Given** a saved key, **When** I replace it with a valid one, **Then** the next request uses the new key without a restart.
3. **Given** a saved key, **When** I try to replace it with one that is refused, **Then** the old key stays in use and I am told why.
4. **Given** a saved key, **When** I remove it and confirm, **Then** it is deleted from this machine and the connection shows "Not connected"; my drafts, rules and settings stay.
5. **Given** the check could not reach the service, **When** I save, **Then** nothing is saved, and I am told it was a connection problem and not a bad key.

---

### User Story 4 - My data survives updates (Priority: P2)

I install a newer version over the one I have, and my drafts, rules, settings and keys are still there.

**Why this priority**: Unsent drafts and rule sets exist nowhere else. It matters from the second version on.

**Independent Test**: Create a rule set and a draft, install a newer build that changes the database structure, and find both unchanged.

**Acceptance Scenarios**:

1. **Given** an older version with data, **When** I install and open a newer one, **Then** a backup is taken first, the data is brought up to date, and everything I had is there, in the data folder I chose before, without being asked for it again.
2. **Given** the backup cannot be taken, **When** the newer version opens, **Then** the data is not changed and I am told why.
3. **Given** data written by a newer version, **When** I open an older version, **Then** it refuses to use the data and says so instead of damaging it.
4. **Given** I uninstall the app, **When** it is gone, **Then** my data folder is still there, and the documentation says where it is and how to delete it.
5. **Given** the app is running, with or without its window, **When** I update or uninstall it, **Then** it closes properly first, and I am asked before a running AI run or push is stopped.
6. **Given** I deleted my data folder, **When** I install the app again, **Then** the installer names the missing folder and lets me choose where the new one goes.

---

### User Story 5 - Keeps working in the background (Priority: P2)

I close the window and the daily fetch and its notification still happen. I can stop the app completely when I want.

**Why this priority**: This keeps the behaviour of feature 003 (D8), which otherwise would stop whenever the window is closed.

**Independent Test**: Close the window, wait for a scheduled fetch, and see the notification; then quit and confirm nothing of the app is still running.

**Acceptance Scenarios**:

1. **Given** the app is open, **When** I close the window, **Then** it stays in the notification area, and the first time it tells me so.
2. **Given** the window is closed, **When** the fetch time comes, **Then** the fetch runs, and clicking its notification opens the inbox in the app window.
3. **Given** the app is in the notification area, **When** I choose Quit, **Then** the app and its database stop completely.
4. **Given** "Start when I sign in to Windows" is on in Setup, Schedule, **When** I sign in, **Then** the app starts without opening its window.
5. **Given** an AI run or a push is in progress, **When** I choose Quit, **Then** the app names it and asks me to confirm first.

---

### User Story 6 - Bring over my existing data (Priority: P3)

As the current user of the web version, I move my database into the desktop app once.

**Why this priority**: It concerns one person, but their drafts, rules and history should not be lost.

**Independent Test**: Take a backup with version v0.1.0, follow the documented steps, and find the same rule sets, drafts and activity in the desktop app.

**Acceptance Scenarios**:

1. **Given** a backup made by v0.1.0, **When** I follow the documented steps on a desktop app with no data of its own, **Then** my rule sets, drafts, settings and activity are there.
2. **Given** the move fails part-way, **When** I look at the old database, **Then** it is unchanged and v0.1.0 still works with it.

### Edge Cases

- The Windows account name or the chosen folder has spaces: installing, starting and backing up all work. It has accented or other non-English letters: the installer says that this path cannot be used and why, and installs nothing. For a folder the user chooses another one; an account whose own profile path has such letters is not supported.
- The app or the computer was stopped abruptly: the next start recovers by itself, and a leftover process of the app does not block it.
- Another program already uses the network port the app would like: the app picks a free one without asking.
- The chosen data folder is missing at start, for example on a drive that is not connected: the app names the folder and offers to try again or to choose where it is now. It never starts with an empty database in its place; to start over, the user runs the installer again and chooses a folder.
- The chosen folder is in a synchronised folder such as OneDrive: the installer warns that synchronising can damage the database, and lets the user decide.
- The chosen folder is on a network drive, inside the installation folder, not writable, or holds other files: the installer refuses it and says why.
- The disk is full: the app says so and does not lose what was already saved.
- Windows cannot protect the keys (encryption not available): the app refuses to save them and says why; it never saves them unprotected.
- The saved keys cannot be read, for example because the folder was copied to another computer or account: the app treats them as missing and asks again; all other data still works.
- A saved GitHub key expires or is revoked: the inbox says so and links to Connections; the first-start screen does not come back.
- Only some of the Jira values are filled in, or the address is not a secure one: saving is refused and the missing or wrong field is named. Zephyr can be saved only when Jira is connected.
- Jira is removed while linked issues are switched on for a repository: reviews run without issues, as today when Jira is not connected.
- Git or Copilot CLI is missing: reading and reviewing by hand work; the actions that need the tool say which one is missing.
- A link to GitHub or Jira is clicked: it opens in the default browser, never inside the app window.

## Experience & Feel *(mandatory)*

- **Audience**: developers and QA engineers who review pull requests; able to create a GitHub token when told how, not expected to use a terminal.
- **Intended emotional tone**: calm and trustworthy. The first-start screen is short, says plainly what each key is for, where it is kept and that it does not leave the machine except to the service it belongs to.
- **Reference sites**: None. It uses the existing design system (`design.md`).

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

- **Write actions**: no new GitHub or git write. The existing ones keep their preview and confirmation.
- **Preview shown before each write**: unchanged.
- **AI proposals**: unchanged; nothing is auto-applied or auto-posted.
- **Audit log entry**: unchanged. Saving or removing a key is not a write to GitHub and is not logged with any part of its value.
- **Copilot CLI scope**: unchanged. Git, Copilot CLI and quick checks still never receive a key held by the app.
- **Untrusted input**: pull request text and links are shown in the app window; that content must not be able to reach the computer or the saved keys.
- **GitHub scopes needed**: unchanged: `repo` and `read:org` on a classic token.
- **Failure handling**: a refused key, an unreachable service and a missing permission are told apart; a failed replacement keeps the previous key.

## Requirements *(mandatory)*

### Functional Requirements

**Install and start**

- **FR-001**: The app MUST be delivered as one installer file for Windows that needs no administrator rights and no other software for reading and reviewing pull requests.
- **FR-002**: The app MUST open in its own window, and only one copy MUST run per Windows account.
- **FR-003**: The app MUST show a starting state while it prepares, and a readable error with the log location when it cannot start.
- **FR-004**: Everything the existing screens do (inbox, pull request, review, resolve, rules, models, activity) MUST work the same in the desktop app.

**Database**

- **FR-005**: The app MUST create, start and stop its own database without any user action.
- **FR-006**: The database, backups, logs and saved keys MUST live in one data folder, outside the installation folder. The Setup page MUST show its location and offer to open it.
- **FR-006a**: The installer MUST have a step to choose the data folder, with a default in the user's Windows profile already filled in.
- **FR-006b**: The installer MUST refuse a folder that is on a network drive, inside the installation folder, not writable, not empty (unless it holds data of this app), or whose path has accented or other non-English letters, and MUST warn about a synchronised folder.
- **FR-006c**: While the chosen data folder exists, an update or reinstall MUST keep it without asking again. When it no longer exists, the installer MUST name it and ask for a folder.
- **FR-006d**: When the data folder cannot be found, the app MUST say so, MUST NOT create a new empty one by itself, and MUST say that the installer can set a new one.
- **FR-006e**: Only the user's own Windows account MUST be able to open the data folder, also when it is outside their profile.
- **FR-007**: The database MUST be reachable only from the same machine and MUST NOT use a password shared between installations.
- **FR-008**: Before changing the structure of existing data, the app MUST take a backup and MUST stop if the backup fails. The last five backups are kept.
- **FR-009**: The app MUST refuse to use data written by a newer version.
- **FR-010**: The app MUST recover by itself after an abrupt stop.
- **FR-011**: Updating or uninstalling MUST NOT delete the data folder.
- **FR-011a**: Updating or uninstalling while the app is running MUST first stop the app and its database as Quit does (FR-024), never by force. If the user keeps the app running, nothing is changed.

**Keys**

- **FR-012**: While the first-start screen has been neither finished nor skipped, the app MUST open on it. It asks for the GitHub key (needed for the inbox), Jira (address, email, key) and Zephyr (address, access key, secret key), each with short instructions for creating it.
- **FR-013**: Every step of the first-start screen MUST be skippable.
- **FR-014**: Setup, Connections MUST let the user add, replace and remove the GitHub, Jira and Zephyr keys at any time. Removing asks for confirmation.
- **FR-015**: A GitHub or Jira key MUST be checked with a read-only request before it is saved, and saved only when it is accepted. The GitHub key must be a classic token with both required permissions; extra permissions are pointed out and do not block saving.
- **FR-016**: Zephyr values MUST be checked for completeness and form, and the screen MUST say that they have not been tested with Zephyr.
- **FR-017**: A saved, replaced or removed key MUST take effect on the next request, without a restart.
- **FR-018**: A saved key MUST NOT be shown again or sent back to the window, in full or in part.
- **FR-019**: Keys MUST be stored encrypted for the signed-in Windows account. If that is not possible the app MUST refuse to save them.
- **FR-020**: Keys MUST NOT appear in the database, backups, logs, error messages, or in what is passed to Git, Copilot CLI or a quick check.
- **FR-021**: The installed app MUST ignore environment files. A development checkout MAY still use one.
- **FR-022**: Messages that today tell the user to edit the environment file, start the database or restart the app MUST instead point to the matching action in the app.

**Background**

- **FR-023**: Closing the window MUST keep the app running in the notification area, with **Open** and **Quit**. The first time, the app says so.
- **FR-024**: Quit MUST stop the app and its database completely, and MUST ask first when an AI run or a push is in progress.
- **FR-025**: The daily fetch, its notification and the sign-in setting MUST keep working. The sign-in setting starts the installed app without its window.

**Safety of the window**

- **FR-026**: The window MUST show only the app's own pages and open every other link in the default browser.
- **FR-027**: Content shown in the window MUST NOT be able to run programs, read files or read saved keys.

**Existing data**

- **FR-028**: Documented steps MUST exist to bring a v0.1.0 backup into a desktop app that has no data of its own, without changing the old database.

### Key Entities

- **Data folder**: the one place with the database, backups, logs and saved keys. Chosen in the installer; by default in the user's Windows profile. Survives updates and uninstalling.
- **Saved key set**: the encrypted GitHub, Jira and Zephyr values. Each service is saved, replaced and removed on its own. Not part of the database or its backups.
- **First-start state**: whether the first-start screen was finished or skipped.
- **Backup**: a copy of the database from before a structure change; the last five are kept.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a clean Windows machine, a person who already has a GitHub key goes from running the installer to seeing their inbox in under 5 minutes, without a terminal or another install.
- **SC-002**: After the first start, the app is ready to use within 10 seconds of opening it.
- **SC-003**: A key can be replaced in under 1 minute, with no restart.
- **SC-004**: A search of the database, backups, logs, page content and child processes for each saved key finds 0 occurrences.
- **SC-005**: In 100% of tested updates from the previous version, all rule sets, drafts, settings and keys are unchanged.
- **SC-006**: Within 10 seconds of Quit, no process of the app is left.
- **SC-007**: All checks that pass for v0.1.0 still pass.

## Assumptions

- Windows 11 (64-bit) only. macOS and Linux are out of scope.
- Moving the data folder from inside the app is out of scope; the choice is made in the installer.
- Automatic updates are out of scope: a new version is downloaded from the project's GitHub releases and installed over the old one.
- The installer is not digitally signed, so Windows may warn on first run; the documentation says what to expect.
- Each person has their own database. Sharing or synchronising data between people or machines is out of scope.
- Encryption protects the keys from other accounts on the machine and in copied files, not from software already running as the same user.
- Git and Copilot CLI are not bundled; each person installs them and signs in with their own account.
- Pages keep the breakpoints and the accessibility and performance rules of the constitution, since they are the same pages.
- Whether the embedded database runs inside a packaged app on a clean machine is unproven. The plan starts with a small trial of this before anything else is built.
