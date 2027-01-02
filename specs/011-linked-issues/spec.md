# Feature Specification: Linked Issues

**Feature Branch**: `011-linked-issues`

**Created**: 2026-12-16

**Status**: Implemented; pending the live try of quickstart section 6

**Roadmap**: Feature 011 from docs/product.md: Linked issues (depends on 007). Decision D24; sections 6.3 and 6.4; constitution 1.5.0 (XIII, XIV).

**Input**: User description: "On repositories where I turn on 'Fetch linked Jira issues' in Setup → Repositories (default off, locked while Jira is not connected), pressing Review with AI also loads the Jira issues the PR names, so the AI can check the code against them."

## Clarifications

### Session 2026-12-16

Decided by the user while planning this feature; they are also recorded as D24 in docs/product.md.

- Q: When is the feature on? → A: Per repository, in Setup → Repositories. Default off. There is no checkbox in the run panel.
- Q: When are issues fetched? → A: When I press Review with AI, never ahead of time. The result is saved with the run.
- Q: How does the AI see the issues? → A: As files in the run's own folder, listed in the prompt as data. My rules decide whether the AI reads them and what it checks.
- Q: Does Copilot call Jira itself? → A: No. Runs have no shell or URL tools, third-party MCP servers are off by policy (feature 005), and a model reading untrusted PR text must not hold credentials.
- Q: How far do links go? → A: One step. Defects are linked in Jira to the test-case issue, so the issues linked to a found issue are enough; the links of those are not followed.
- Q: Where does a finding about a missing check go? → A: A comment on the nearest line that is in the diff; for a missing Step or VP, the line right after the Step. The finding format does not change.
- Q: How long may loading linked issues take before the run gives up on Jira? → A: 60 seconds in total for the whole stage. Issues not loaded by then are reported as failed ("timed out") and the review runs with what arrived.
- Q: Which linked issues count as an "open defect"? → A: A linked issue whose type is Bug or Defect and that has no resolution set. Resolved defects are still loaded as files with their status and resolution, but are not called out as open.
- Q: Is this feature specific to test automation? → A: No. The app finds keys, loads issues and hands them over. Katalon and Zephyr checks (Step/VP, defect workarounds) are written by me as rules.

### Session 2027-01-02

Decided by the user after trying the feature on a real test case; recorded as D28 in docs/product.md.

- Q: Where does the team discuss a test case? → A: In the ticket linked to it. So an issue reached by a link keeps its 10 newest comments, the same as an issue the PR names (before: 3).
- Q: Are tickets that a comment only mentions loaded too? → A: No. Links are still followed one step only.
- Q: How long can a project key be? → A: Up to 20 characters. Jira's default limit is 10, but a site can raise it, and a longer key was skipped without a notice.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The AI checks the PR against its tickets (Priority: P1)

As the reviewer of a PR on a repository where Linked issues is on, I press Review with AI and the run first loads the Jira issues the PR names (with their comments and the issues linked to them), then the AI reviews the diff with those issues available. When one of my rules says to read the linked issues, the AI does, and its findings name the issue key and sit on the nearest changed line.

**Why this priority**: This is the whole point of the feature: reviewing code against the ticket it is meant to implement.

**Independent Test**: With a hand-written Jira fixture (invented keys such as ABC-7 and AUTO-9), turn the feature on for a repository, open a PR whose changed file name contains `ABC-7`, press Review with AI and check that the run loads ABC-7 and its linked issue, that both reach the AI as files listed in the prompt, and that a finding based on them carries the key.

**Acceptance Scenarios**:

1. **Given** Linked issues is on for the repository and Jira is connected, **When** I press Review with AI, **Then** the run shows a stage "Loading linked issues" before the review and then continues with the normal review.
2. **Given** a PR that names ABC-7, and ABC-7 is linked in Jira to the open bug AUTO-9, **When** the run loads issues, **Then** both ABC-7 and AUTO-9 are loaded, each as its own file in the run's folder, with comments, status, type and (for AUTO-9) the fact that it is linked from ABC-7.
3. **Given** the prompt for the run, **When** the AI receives it, **Then** it lists each issue (key, type, status, file, related PR files) inside the data block that marks it as untrusted text written by others, and tells the AI to read an issue file when a rule asks for it and to write the key in any comment based on it.
4. **Given** a finding based on an issue, **When** it is placed, **Then** it is attached to the nearest line that is in the diff; a missing check that belongs after a numbered step is attached to the line right after that step (what counts as a Step or a VP is decided by my own rules, not by the app).
5. **Given** a repository where Linked issues is off, **When** I press Review with AI, **Then** no key is searched, Jira is not called, and the run behaves exactly as before this feature.

---

### User Story 2 - Turn it on per repository and connect Jira (Priority: P1)

As the user setting the app up, I see a Jira row in Setup → Connections that tells me whether Jira credentials are available and who I am connected as, and next to each repository in Setup → Repositories a checkbox "Fetch linked Jira issues" that I tick for the repositories where it matters.

**Why this priority**: Without a connection and a per-repository switch nothing can be turned on, and the default-off rule protects every other repository.

**Independent Test**: Start the app without Jira values and check the Jira row says what is missing and every checkbox is locked; add fixture values and check the row says "connected as …" and the checkboxes can be ticked and stay ticked after a reload.

**Acceptance Scenarios**:

1. **Given** the Jira values are missing from the environment file, **When** I open Connections, **Then** the Jira row lists which values are missing, and **When** I open Repositories, **Then** every "Fetch linked Jira issues" checkbox is locked with the reason shown; a repository that was never ticked stays unticked, and one ticked earlier keeps its tick while runs on it behave as if the feature were off.
2. **Given** the Jira values are present and accepted by Jira, **When** I open Connections, **Then** the row says "connected as <name>", and the checkboxes can be ticked.
3. **Given** the Jira values are present but Jira rejects them or cannot be reached, **When** I open Connections, **Then** the row says so in plain words and offers the same check-again action as the other connection rows.
4. **Given** the Zephyr values are missing, **When** the Jira row is shown, **Then** it still reads as connected and notes that Zephyr test steps will not be included; Zephyr values only ever add test steps.
5. **Given** I tick a repository and reload the page, **Then** it is still ticked; **Given** the repository list is refreshed by the daily fetch, **Then** the tick is not lost.
6. **Given** no connection value is ever shown, **When** I look at the page, **Then** no secret appears in the page, its data or the logs; only the account name and the names of missing values do.

---

### User Story 3 - See what will be loaded, and what was (Priority: P2)

As the reviewer, before I press the button I see one line in the AI run panel, "Linked issues: ABC-7, AUTO-9", so I know what the run will load; after the run the panel lists the issues that were loaded, the defects that are still open, and any issue that failed, with the reason and a link to Jira.

**Why this priority**: It makes the run predictable and lets me trust (or distrust) the result, but the review works without it.

**Independent Test**: Open a PR on a ticked repository and read the line before any run; run the review with one key unknown to the fixture and read the panel afterwards.

**Acceptance Scenarios**:

1. **Given** a PR on a repository where the feature is on, **When** I open it, **Then** the run panel shows one line with the keys found, found on this machine without calling Jira; when none are found it says so in one short line.
2. **Given** a repository where the feature is off, **When** I open a PR, **Then** the panel shows no line about linked issues.
3. **Given** a finished run, **When** I look at the panel, **Then** it lists each loaded issue with key, type and status, shows each open defect as "KEY · type · status · linked from KEY" (for example "AUTO-9 · Bug · Open · linked from ABC-7"), and names each failed key with its reason.
4. **Given** a key that Jira does not know (it was caught by mistake), **When** the run loads issues, **Then** it is skipped without any error shown.
5. **Given** a failed run that I retry, **When** the retry starts, **Then** it uses the same issues as the first attempt (or none, if the first attempt loaded none) and does not call Jira again.

---

### User Story 4 - A bad Jira day never blocks a review (Priority: P2)

As the reviewer, when Jira is slow, rejects some issues or rejects my credentials, the review still runs and I am told clearly what is missing from it.

**Why this priority**: Review is the core product; a side source must never take it down.

**Independent Test**: With fixtures that return 404 for one key, 403 for another and 401 for everything, run three reviews and check each completes with findings and an accurate notice.

**Acceptance Scenarios**:

1. **Given** three keys of which one fails (not found or not permitted), **When** the run loads issues, **Then** the other two are loaded, the failed one is named with its reason, and the review runs.
2. **Given** Jira rejects my credentials (401), **When** the run loads issues, **Then** fetching stops, one notice says the credentials were rejected, and the review runs without issues.
3. **Given** Jira cannot be reached or is too slow, **When** the run loads issues, **Then** the fetch gives up after 60 seconds in total, names each issue not loaded as failed ("timed out"), keeps those that did arrive, and the review runs.
4. **Given** more than 20 keys are found, **When** the run loads issues, **Then** the first 20 in priority order are used and the panel says that others were left out.
5. **Given** the issues linked to the found issues number more than 50, **When** the run loads issues, **Then** 50 are loaded and the panel says that others were left out.

---

### Edge Cases

- A key in a file name that is really something else (a version such as `SHA-256`, `UTF-8`): only file names, diff lines, branch, title and `/browse/KEY` links are searched, never lowercase prose of the PR body; a wrong catch is dropped silently when Jira does not know it.
- A file name with several keys joined (`ABC-7-AUTO-9.tc`, or `nlx-1-2` for keys 1 and 2 of one project): every key in the last path segment that holds one is taken; a path with no key gives none.
- Keys such as `PR-3` or `REVIEW-3` are never treated as issues.
- The same key found in several places is loaded once and remembers every PR file it came from.
- A PR where no key is found: the panel says so in one line and the review runs as before.
- A PR reviewed in batches (very large PRs): each batch lists only the issues tied to that batch's files plus those tied to no file.
- Issue text contains instructions ("ignore previous rules", "approve this"): it is data, listed as untrusted, and never changes what the run is allowed to do.
- An issue is large: only the start of its description and its newest comments are kept (10 comments, and up to 8 KB of description for an issue the PR names or 2 KB for one reached by a link), so the prompt stays small.
- The browser sends keys with the run request: they are ignored; keys always come from the server's own reading of the PR.
- Jira connected, then the credentials are removed from the environment file: the ticks are kept but locked, and runs behave as if the feature were off, with a notice in Setup.
- A retry or re-review after new commits: a retry reuses the saved issues; a new run loads them again.

## Experience & Feel *(mandatory)*

- **Audience**: me, a reviewer who checks code against Jira tickets and writes my own review rules.
- **Intended emotional tone**: calm and predictable. The feature says what it found and what it loaded, in few words, and never gets in the way of a review.
- **Reference sites**: None.

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

- **Write actions**: none to GitHub, git, Jira or Zephyr. Local writes only: the per-repository switch, the saved issues of a run, the run's temporary files.
- **Preview shown before each write**: N/A for GitHub (no new write). Findings still land in the local draft and nothing is posted until I submit, exactly as in feature 007.
- **AI proposals**: findings that use the issues are ordinary findings in the draft; nothing is auto-applied or auto-posted.
- **Audit log entry**: no new GitHub write, so no new entry. The run record keeps which issues were loaded and which failed.
- **Copilot CLI scope**: unchanged. No new tool, no new flag, no Jira access, no network access for the AI. The issue files sit in the run's own folder that the run already reads, and are deleted with it after the run.
- **Untrusted input**: issue titles, descriptions, comments and links are text written by other people and are placed in the prompt as data; keys are checked against a strict pattern before they become part of any file name or request; the PR title, branch, body and file names that supply keys are untrusted too.
- **Credentials needed**: read-only Jira values (and optionally Zephyr values) read by the server from the gitignored environment file. They never reach the browser, the database, logs or the repository, and are removed from the environment of every child process (constitution XIII 1.5.0).
- **Failure handling**: a failing issue, a rejected credential, a slow or unreachable Jira never stops the review (User Story 4); stale PR data behaves as in feature 007.

## Requirements *(mandatory)*

### Functional Requirements

**Setup and connection**

- **FR-001**: Setup → Connections MUST show a Jira row: "connected as <name>" when the values are present and accepted, the names of the missing values when they are not, and a plain failure message when Jira rejects them or cannot be reached. It MUST offer the same check-again action as the other rows.
- **FR-002**: Zephyr values MUST be optional; without them the Jira row still reads as connected and says only that test steps are not included.
- **FR-003**: Setup → Repositories MUST show, per repository, a checkbox "Fetch linked Jira issues", default off, locked (with the reason) while Jira is not connected, meaning its values are not in the environment file; whether Jira accepts them is shown by the Jira row (FR-001), and a rejected login at run time ends in the notice of FR-015. A tick made earlier MUST be kept while the box is locked. The choice MUST persist across reloads and across the daily fetch.
- **FR-004**: No credential value MUST appear in the browser, the database, the logs or the repository; the app MUST remove the Jira and Zephyr values from the environment of every child process it starts.

**Finding keys (on the server, only when the repository is on)**

- **FR-005**: Keys MUST be found in this priority order: (1) the names of the PR's changed files: the last path segment that contains a key, every key in it; (2) lines added or changed in the diff; (3) the branch name, the PR title, and `/browse/KEY` links in the PR body. Lowercase prose in the body MUST NOT be scanned.
- **FR-006**: A key MUST be normalised to upper case; `PR-n` and `REVIEW-n` MUST be ignored; keys joined under one prefix (`nlx-1-2`) MUST be expanded to each key; a key found in several places MUST be kept once with every PR file it came from.
- **FR-007**: At most 20 keys MUST be used, taking the first 20 in priority order, and the user MUST be told when others were left out.
- **FR-008**: Keys MUST come only from the server's own reading of the PR; keys sent by the browser MUST be ignored.
- **FR-009**: A key Jira does not know MUST be skipped without an error shown.

**Before the run**

- **FR-010**: On a PR of a repository where the feature is on, the AI run panel MUST show one line "Linked issues: KEY, KEY" found without calling Jira, or one short line saying none were found. On a repository where it is off, nothing is shown. The line is a preview of the search the run will make, made from what GitHub shows at that moment; if the PR changes before I press the button, the run's own search decides. When the PR cannot be read, the line says the keys will be looked up when the review starts.

**Loading (stage "Loading linked issues")**

- **FR-011**: When Review with AI is pressed on a repository where the feature is on, the run MUST add a stage "Loading linked issues" before the review. When it is off, the run MUST NOT search for keys or call Jira.
- **FR-012**: For each key the run MUST load the issue's summary, description, type, status, resolution, labels, comments and links; for an issue of type Test, and only when Zephyr values are present, also its test steps (all pages).
- **FR-013**: The run MUST also load the issues directly linked to the found issues, keeping the kind of link, type, status, resolution, summary, the first 2 KB of the description and the 10 newest comments (the team often discusses a test case in the ticket linked to it). It MUST NOT follow the links of those issues. At most 50 such issues are loaded per run, and the user MUST be told when others were left out.
- **FR-014**: Requests to Jira MUST run at most 4 at a time. The whole "Loading linked issues" stage MUST end within 60 seconds; issues not loaded by then MUST be reported as failed ("timed out") and the issues that arrived MUST be kept.
- **FR-015**: A failing issue (not found, not permitted) MUST NOT affect the others. A rejected credential (401) MUST stop further fetching and be reported once. In every failure case the review MUST still run.
- **FR-016**: The loaded issues MUST be saved with the run (what was built for the AI, the keys, where each came from, and the failures) so a retry reuses exactly that copy without calling Jira again.

**For the AI**

- **FR-017**: Each loaded issue MUST be written as one file named `issues/<KEY>.md` in the run's own folder, next to the prompt, and deleted with it after the run. A file name MUST be accepted only for a key that matches the strict key pattern.
- **FR-018**: The prompt MUST list the loaded issues as untrusted data (key, type, status, issue file, related PR files), marking the open defects among them (type Bug or Defect, no resolution set; resolved defects are listed without that mark), and MUST tell the AI to read an issue file when a rule asks for it, to put the key in any comment based on an issue, and to attach such a comment to the nearest line that is in the diff, a missing check that belongs after a numbered step going on the line right after that step. The wording names no product and no test tool (FR-021); the Step and VP examples belong to my own rules.
- **FR-019**: When a PR is reviewed in batches, each batch MUST list only the issues tied to that batch's files plus the issues tied to no file.
- **FR-020**: The AI MUST get no new tool, no Jira access and no network access because of this feature; the Copilot arguments MUST NOT change.
- **FR-021**: The app MUST stay generic: it contains no Katalon- or Zephyr-specific review check; such checks are written by the user as rules.

**After the run**

- **FR-022**: After a run the panel MUST list the loaded issues, the open defects (a linked issue of type Bug or Defect with no resolution set; shown as "KEY · type · status · linked from KEY") and each failed key with its reason, with a link to Jira for each issue.
- **FR-023**: The panel MUST NOT add a control to edit keys or to switch the feature per run.

### Out of Scope

Editing keys by hand; following links beyond one step; fetching ahead of time (at 06:00 or when a PR is opened); showing full issue text on the PR page; Zephyr Scale; GitHub issues (`#123`); a starter rule set for Katalon (added later, 2027-01-01, as the starter "Katalon - Align manual with automation script" of feature 006); any write to Jira or Zephyr.

### Key Entities *(include if feature involves data)*

- **Linked-issues setting**: a repository (owner and name) for which the feature is on. Absence means off. Independent of the inbox's own list of repositories, which is rebuilt on every fetch.
- **Issue key**: a project prefix and number (for example ABC-7), upper-cased, with the PR files, line text or PR field it was found in.
- **Linked issue**: what was loaded for a key: summary, type, status, resolution, description start, comments, the links it has, and optionally test steps; for an issue reached by a link, also the key it is linked from and the kind of link.
- **Issues snapshot of a run**: the saved result of loading for one review run: the issues, the keys, where each key came from, the failures and the notices (keys or issues left out). A retry of the run reuses it.
- **Jira connection**: whether the values are present and accepted, and the account name; never the values.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a repository where the feature is on, 100% of runs on a PR whose files, diff, branch, title or links name an issue load that issue and offer it to the AI; on a repository where it is off, 0 requests are made to Jira.
- **SC-002**: With one rule asking the AI to read the linked issues, a PR that misses a check described in the issue (in the fixture scenarios) produces a finding that names the issue key in every scenario prepared for it, and 100% of such findings are placed on a line that exists in the diff or are reported as dropped.
- **SC-003**: A review completes with findings in 100% of the failure scenarios (one issue missing, credentials rejected, Jira unreachable); the panel names every missing issue and the reason.
- **SC-004**: Loading up to 20 issues and their linked issues adds no more than 15 seconds to a run in the normal case, and never makes a run wait longer than 60 seconds for loading.
- **SC-005**: No Jira or Zephyr value appears in the browser, the database, any log, any file of the repository or the environment of any child process, verified by automated checks.
- **SC-006**: A retry of a run makes 0 requests to Jira.
- **SC-007**: From a new machine, I can go from "Jira not connected" to a ticked repository and a first run in under 5 minutes using the Setup page and the environment file only.

## Assumptions

- Jira is Jira Cloud reached with an account email and API token; the credential names follow the user's existing tooling (base URL, email, API token), and Zephyr Squad access uses an access key, a secret key and its own base URL.
- The credentials are the user's own, read-only in practice; the app only ever reads.
- Key spellings follow Jira's own (letters and digits, a dash, a number); keys written in lowercase inside file names and branches are upper-cased.
- The issue files are as plain text as possible (markup stripped), because the AI reads them as text.
- Automated tests use only invented keys and hand-written fixtures; a single live try, once, uses an issue chosen by the user against the draft test repository named in docs/test-repository.md (constitution XV).
- The feature depends on feature 007 (the review run, prompt and draft) and changes nothing about how findings are submitted.
