# Feature Specification: PR Detail (Read-Only)

**Feature Branch**: `004-pr-detail-readonly`

**Created**: 2026-12-11

**Status**: Draft

**Roadmap**: Feature 004 from docs/product.md: PR detail (read-only) (depends on 003).

**Input**: User description: "Feature 004 from docs/product.md: PR detail (read-only)". Roadmap intent: "Conversation / Files changed views, review threads and general comments with their states (6.1.1–6.3 detail views); "new since I last opened" badges in the inbox."

## Clarifications

### Session 2026-12-11

- Q: Should the local **done** mark on general comments be built in this feature or wait for 008? → A: Built here: set and unset by hand, local only. Feature 008 may add automatic marking when a reply is posted.
- Q: When a file marked viewed is changed by a new commit, should its viewed mark be cleared? → A: Yes, cleared when that file's diff changes; marks on files whose diff did not change are kept.
- Q: How long should the stored offline copy of a PR's detail be kept? → A: Only while the PR is open and in my fetched lists. Once a PR is merged or closed (or leaves my lists), its stored copy, baseline, viewed marks and done marks are deleted and the app no longer shows it; it is read on GitHub instead.
- Q: Should the side panel start on All or Unresolved on a PR awaiting my review? → A: All (resolved and outdated included); on my own PRs it starts on Unresolved.
- Q: Do the **New** markers inside a PR disappear when I reload or press Refresh? → A: No, not within a visit; a visit lasts while openings are less than 30 minutes apart, and the next visit marks only what is new since the previous one (settled in planning, research R2).
- Q: Does reading a stored copy (GitHub unreachable) count as opening the PR? → A: No; the inbox badge and the markers stay as they were.
- Q: Are the two Markdown packages used to render GitHub text allowed by Constitution II? → A: Yes; they parse content into React elements and ship no components or styles, so they are not a UI or styling library (confirmed by the developer, 2026-12-11).

### Session 2027-01-02

- Q: Should code in the diff be coloured by syntax, as on GitHub? → A: Yes (asked by the developer). It replaces the earlier "nice-to-have, not required" assumption and adds the five `--color-syntax-*` tokens, the one exception to the "no token change" rule of FR-026 (FR-031).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open a PR and read its Conversation (Priority: P1)

As the developer, I click a PR in the inbox (My PRs or Awaiting my review) and it opens inside the app, laid out the way GitHub shows a PR. The **Conversation** tab shows a header (title, PR number, repository, base and head branch, draft state, CI status, review state, a link to the PR on GitHub), the description, and a single timeline of what happened: general comments, submitted reviews with their summary text, and commits pushed.

**Why this priority**: Without a readable PR there is nothing for the AI features (007, 008) to build on, and the inbox's "open in app" stays dead. This is the smallest slice that makes the inbox useful for reading.

**Independent Test**: With the GitHub API replaced by recorded responses, press "open in app" on a row, check the header, description and timeline against the recorded PR, and switch between the two tabs. Delivers a read-only PR view even before the diff or badges exist.

**Acceptance Scenarios**:

1. **Given** a row in either inbox tab, **When** I choose "open in app", **Then** the PR opens in the app (the notice "not available yet" from feature 003 is gone) and I can come back to the inbox with its tab, filters and sort as I left them.
2. **Given** an open PR, **When** the Conversation tab loads, **Then** the header shows title, number, repository, base and head branch, draft state, CI status, review state, and a link that opens the PR on GitHub in the browser.
3. **Given** a PR with a description, general comments and submitted reviews, **When** I read the timeline, **Then** it lists them in time order, each with its author, time and text, and each review shows its verdict (approved, changes requested, commented) and its summary text when it has one.
4. **Given** commits pushed to the PR, **When** I read the timeline, **Then** each push appears as a commit entry (short message, author, time) in its place in the timeline.
5. **Given** descriptions and comments written in GitHub's text format, **When** they are shown, **Then** headings, lists, code, quotes, links and tables are formatted, and no markup from GitHub text is ever executed or able to change the page.
6. **Given** a comment that contains a code suggestion, **When** I read it, **Then** it is shown as a "Suggested change" diff and is not applicable from the app (read-only).
7. **Given** the PR is a fork PR, **When** I open it, **Then** reading works the same and nothing in this feature depends on where the head branch lives.

---

### User Story 2 - Read the changes in Files changed, with threads inline (Priority: P1)

As the developer, in the **Files changed** tab I see the list of changed files with their added and removed line counts and a diff viewer. I can switch between unified and split, collapse a file, and mark a file as **viewed**. Review threads appear **inline in the code, under the line they refer to**, each with its full conversation and its state (unresolved, resolved, outdated).

**Why this priority**: Reading the diff with the existing threads in place is the core of both later flows: resolving comments on my PR (008) and reviewing someone else's PR without repeating what is already said (007).

**Independent Test**: Open a recorded PR that has several files, a renamed file, a binary file and threads in each state; check the file list, both diff layouts, collapse, viewed marks and each thread's position and state.

**Acceptance Scenarios**:

1. **Given** a PR with changed files, **When** I open Files changed, **Then** every file is listed with its path, change type (added, modified, deleted, renamed) and added and removed lines, plus totals for the whole PR.
2. **Given** a file diff, **When** I switch between unified and split, **Then** the same lines are shown in the chosen layout and my choice is remembered for the next PR.
3. **Given** a file in the list, **When** I collapse it or mark it **viewed**, **Then** the diff folds, the viewed mark persists across restarts, and a counter shows how many files are viewed out of the total. Viewed marks are local only and are never sent to GitHub.
   If a later commit changes that file's diff, its viewed mark is cleared and the counter drops; files whose diff did not change keep their mark.
4. **Given** a review thread anchored to a line, **When** I look at that line in the diff, **Then** the thread's comment box appears directly under it with all replies in order, each with author and time, and the thread's state label.
5. **Given** a thread whose line no longer exists in the current diff (outdated), **When** I look for it, **Then** it still appears at its file with the label **Outdated** and the code it was written against, never silently dropped.
6. **Given** a thread that is resolved, **When** I view it, **Then** it is shown collapsed under its line with the label **Resolved**, who resolved it when GitHub says so, and I can expand it.
7. **Given** a file that is renamed without changes, binary, empty, or too large for GitHub to show, **When** I open it, **Then** the app says so in plain words ("Renamed, no content changes", "Binary or empty file: no text changes to show", "Diff too large to show: open on GitHub") instead of showing a broken or empty diff. GitHub does not tell a binary file from an empty one, so they share one sentence that names both.
8. **Given** a PR with many files, **When** I open Files changed, **Then** the file list is usable at once and large diffs do not freeze the page.

---

### User Story 3 - Find and follow threads and general comments (Priority: P1)

As the developer, a side panel lists the review threads and the general comments of the PR so I can jump to any of them. It filters to **unresolved** (the default on My PRs) or **all**, and each entry shows its state. General comments (PR conversation comments and review summary text) cannot be resolved on GitHub, so I keep a local **done** mark on each; the unresolved filter hides the ones marked done.

**Why this priority**: This is the "what is left to do on this PR" view that Resolve with AI (008) will start from, and a way to avoid duplicating existing comments when reviewing (007).

**Independent Test**: On a recorded PR with threads in all three states and several general comments, use the panel to filter, jump, and mark general comments done; confirm that nothing changes on GitHub and that the marks survive a restart.

**Acceptance Scenarios**:

1. **Given** My PRs, **When** I open the PR, **Then** the panel opens with **Unresolved** selected, and with **All** I also see resolved and outdated threads; on Awaiting my review the default is **All**.
2. **Given** an entry in the panel, **When** I select it, **Then** the page scrolls to that thread's box in the diff (or to the comment in the General section) and shows it as the current one.
3. **Given** the panel, **When** I read an entry, **Then** it shows the file and line (or "General"), the author, a one-line excerpt, the reply count and its state (unresolved, resolved, outdated, done).
4. **Given** a general comment or review summary, **When** I mark it **done**, **Then** it is marked locally, the unresolved filter hides it, I can unmark it, and nothing is sent to GitHub.
5. **Given** the counts in the panel, **When** I compare them with the inbox row of the same PR, **Then** the unresolved thread count is the same, and general comments are counted separately and clearly labelled.
6. **Given** only the keyboard, **When** I move through the panel, **Then** I can reach every entry, jump to it and return to the panel without a mouse.

---

### User Story 4 - See what is new since I last opened a PR (Priority: P2)

As the developer, each inbox row shows a **new** badge when the PR changed since I last opened it: new comments, new commits, new reviews. The badge says which kinds of change and how many. Opening the PR clears it, and inside the PR the new items are marked so I can find them.

**Why this priority**: It turns the inbox from a list into a to-do signal, but it needs the detail view (US1–US3) to exist first.

**Independent Test**: On recorded data, open a PR, change the recorded PR (extra comment, commit and review), refresh the inbox, and check the badge; open the PR again and check it clears and that the new items were marked.

**Acceptance Scenarios**:

1. **Given** a PR I have opened before and that has since received comments, commits or reviews, **When** I see its inbox row after a fetch, **Then** it shows **new** with the kinds and counts (for example "2 comments, 1 commit").
2. **Given** a PR with nothing new since I last opened it, **When** I see its row, **Then** it shows no badge.
3. **Given** a PR I have never opened, **When** I see its row, **Then** it shows no activity badge (there is nothing to compare with); I am not told things are "new" that I have never seen a baseline for.
4. **Given** a PR with new items, **When** I open it, **Then** the new items are marked **New** in the timeline, in the diff threads and in the side panel, and the row's badge clears once the PR has been opened.
5. **Given** a PR I opened, **When** I come back later (more than 30 minutes after my last opening) and it has changed again, **Then** only the changes after my previous opening are marked **New** and counted. Reloading the PR or pressing Refresh within 30 minutes of my last opening is the same visit: the **New** markers stay, and anything that arrived since is marked too.
6. **Given** a comment or review I wrote myself, **When** it appears on a PR, **Then** it does not count as new for me.
7. **Given** the inbox badge, **When** it is read by a screen reader, **Then** it is announced with the kinds and counts in words, and its meaning does not depend on color.

---

### User Story 5 - Honest states while reading (Priority: P3)

As the developer, I always know how fresh what I am reading is and what to do when it cannot load. The detail view says when it was loaded, offers **Refresh**, keeps showing the last good copy when GitHub cannot be reached, and says plainly when a PR was updated, is no longer tracked (merged or closed) or is no longer accessible.

**Why this priority**: Product principle 5 ("stays honest about staleness") starts here: later features write against what this view shows.

**Independent Test**: Simulate each condition with recorded responses (offline, rate limit, PR updated, PR merged, no access, very large PR) and check the plain-words message and next step for each.

**Acceptance Scenarios**:

1. **Given** the detail view, **When** it is shown, **Then** it says when it was loaded from GitHub and offers **Refresh**, which reloads it and shows that a reload is running.
2. **Given** a PR I opened before and no network, **When** I open it, **Then** the last stored copy is shown with the time it was loaded and a notice that it may be out of date. Reading a stored copy does not count as opening the PR: the inbox badge and the **New** markers stay as they were, because I have not seen what is newer.
3. **Given** a PR I never opened and no network, **When** I try to open it, **Then** the app says it needs the network for the first load and offers retry; no blank page, no spinner forever.
4. **Given** GitHub's rate limit is reached, **When** a load is refused, **Then** the view says so and says when it can be retried, without a retry loop; the last stored copy stays visible if there is one.
5. **Given** a PR that has been merged or closed since the inbox fetch, **When** I open it, **Then** the app says it is merged or closed and no longer tracked, shows none of its content, and links to it on GitHub and back to the inbox; its stored copy and local marks are deleted.
6. **Given** a PR that no longer exists or that my token can no longer access, **When** I open it, **Then** the view says it cannot be found or read (GitHub does not say which of the two it is), with a link back to the inbox, and no stack trace or raw error.
7. **Given** a PR that changed on GitHub while the view was open, **When** I press Refresh, **Then** the changed parts update and the new items are marked, without losing my place more than necessary.
8. **Given** a very large PR (hundreds of files), **When** I open it, **Then** the view says if it is showing a partial list and links to GitHub for the rest, rather than appearing complete when it is not.

---

### Edge Cases

- A PR with no description: the Conversation tab says "No description" instead of an empty block.
- A PR with no changed files (for example only a base change) or an empty diff: Files changed says so.
- Hundreds of comments or threads: the timeline and panel stay usable and the page keeps within the performance budget.
- Deleted users (shown by GitHub as "ghost"), bots and apps as authors: shown with a plain name, never a broken entry.
- A comment or review that was deleted on GitHub between loads: it disappears at the next load, and a "new" count never goes negative.
- A review with only a verdict and no text, and a review with only line comments: shown as a review entry with the verdict and the number of its line comments.
- Pending (unsubmitted) reviews by other people are never visible to me and are not shown; my own pending review on GitHub is out of scope here (feature 007).
- Images and attachments in descriptions and comments: shown as a link to open on GitHub, not loaded inline, because they can be private and the token must never reach the browser.
- Very long titles, branch names, file paths and lines: truncated or wrapped without horizontal page scroll; full value on hover, focus and for assistive technology; long diff lines scroll inside their code area.
- Free text from GitHub (titles, comments, branch names, file paths, author names) containing markup, control characters or look-alike characters: shown as text or safe formatting only, never interpreted as markup or as a command.
- Rapidly switching between PRs or tabs: only the PR currently shown is displayed, and an earlier slow response never replaces it.
- A PR opened from two browser tabs: both show the same stored viewed marks and done marks.
- A PR merged or closed while I read it: at the next load, Refresh or fetch it is replaced by the "merged or closed, no longer tracked" message, and its stored data is deleted.
- The PR was force-pushed: commits shown reflect the current head; threads whose code moved are Outdated, not lost.
- Time zone or daylight-saving changes: times shown in local time, consistently with the inbox.

## Experience & Feel *(mandatory)*

- **Audience**: The same developer/QA engineer as in features 002 and 003, who opens a PR in short, task-focused sessions ("clear the comments on my PR", "read this PR before standup") and already knows GitHub's PR layout.
- **Intended emotional tone**: Familiar, dense and calm. The layout mirrors GitHub's Conversation and Files changed so nothing has to be relearned, but it uses the app's own design system, not GitHub's styling. What is on GitHub, what is new, and what is only local (viewed, done) are always visibly different, by words and markers and never by color alone.
- **Reference sites**: None. Layout follows the structure of GitHub's PR page as described in product brief 6.1.1 (decision D9), using the locked design system from feature 002 (`design.md`) without changing any token.

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

- **Write actions**: None to GitHub or git. The only writes are to the app's own local database: the last-opened marker per PR, viewed marks on files, done marks on general comments, a stored copy of the last loaded detail, and the diff layout choice. None of these is ever sent to GitHub.
- **Preview shown before each write**: N/A for GitHub or git. Local marks are set by an explicit click or toggle and can be undone.
- **AI proposals**: None. No AI run exists in this feature and no AI control appears in the view; the AI run panel arrives with features 007 and 008.
- **Audit log entry**: None required, since nothing is written to GitHub or git.
- **Copilot CLI scope**: None. No Copilot CLI call, no clone, no worktree, no git command in this feature.
- **Untrusted input**: PR titles, descriptions, comments, review text, branch names, file paths, author names and diff content are untrusted. They are shown as text or as safely formatted text only; they never execute, never change the page's structure or behavior, never reach a command, and links in them open only as links the user clicks. Images are not loaded automatically.
- **GitHub scopes needed**: `repo` only, to read the PR, its files, threads, reviews, comments and commits; `read:org` stays as in feature 003. No new scope. The token stays server side and never reaches the browser, the database, logs or error messages (Constitution XIII).
- **Failure handling**: Rate limit, no network, PR gone or no longer accessible, token problems, oversized or partial data and a PR updated since it was loaded each have a plain-words message and a next step; the last good stored copy stays visible; there are no retry loops.

## Requirements *(mandatory)*

### Functional Requirements

**Opening a PR and navigation**

- **FR-001**: "Open in app" on every inbox row MUST open that PR's detail in the app, replacing the inactive "not available yet" state from feature 003. Returning to the inbox MUST keep the tab, filters, search and sort as left.
- **FR-002**: A PR's detail MUST be reachable by its own address, so it can be opened directly, reloaded and reopened from the browser history; a PR not in the inbox (for example a PR hidden by the repository scope) MUST still open if it is open and the token can read it; a PR that is not in my fetched lists is shown live and is not stored, so viewed and done marks are not offered on it (the view says why).
- **FR-003**: The detail MUST have two views, **Conversation** and **Files changed**, switchable without losing the position in the other view, with the PR header always visible.
- **FR-004**: The detail MUST work for open PRs in either inbox tab, draft or not, and for PRs from forks. A merged or closed PR MUST NOT be shown or stored: opening one shows a plain message with a link to it on GitHub and back to the inbox.

**Header and Conversation**

- **FR-005**: The header MUST show title, number, repository, base and head branch, draft state, CI status, review state, and a link that opens the PR on GitHub in the browser.
- **FR-006**: The Conversation view MUST show the description and one time-ordered timeline of general comments, submitted reviews (verdict and summary text, with the number of line comments they contain) and commits pushed.
- **FR-007**: Text from GitHub MUST be shown with its formatting (headings, lists, code, quotes, links, tables, task lists) while ensuring no markup, script or attribute from it can execute or alter the page; images MUST NOT be loaded automatically and MUST be offered as links.
- **FR-008**: Code suggestions in comments MUST be shown as "Suggested change" diffs and MUST NOT be applicable from this feature.

**Files changed and threads**

- **FR-009**: Files changed MUST list every changed file (as far as GitHub provides) with path, change type and added and removed lines, show PR totals, and say when the list is partial and link to GitHub for the rest.
- **FR-010**: The diff viewer MUST offer unified and split layouts (the choice persisting), per-file collapse, and a per-file **viewed** mark that persists locally, with a viewed counter; a file's viewed mark MUST be cleared when that file's diff changes (for example after a new commit) and kept otherwise; viewed marks MUST NOT be sent to GitHub.
- **FR-011**: Review threads MUST be shown inline under the line they refer to, with all replies in order and each comment's author and time, and with state **unresolved**, **resolved** or **outdated**; outdated threads MUST stay visible at their file with the code they were written against; resolved threads MUST be collapsed by default and expandable.
- **FR-012**: Renamed-without-changes, binary or empty, and too-large-to-show files MUST each be explained in plain words and MUST NOT appear as a broken or empty diff (GitHub does not distinguish binary from empty, so one sentence names both).
- **FR-013**: Large PRs MUST remain usable: the file list available at once and diff content not blocking interaction.

**Side panel, general comments and local marks**

- **FR-014**: A side panel MUST list review threads and general comments (PR conversation comments and review summary text) with file and line or "General", author, excerpt, reply count and state, and MUST let me jump to each one.
- **FR-015**: The panel MUST filter **Unresolved** or **All**; the default MUST be Unresolved on a PR I authored and All on a PR awaiting my review.
- **FR-016**: Each general comment and review summary MUST have a local **done** mark that I can set and unset; the Unresolved filter MUST hide items marked done; the mark MUST persist locally and MUST NOT be sent to GitHub.
- **FR-017**: The unresolved thread count shown in the detail MUST match the one in the inbox row for the same PR after the same fetch; general comments MUST be counted separately and labelled as such.

**New since I last opened**

- **FR-018**: Each inbox row MUST show a **new** badge listing the kinds and counts of changes (comments, commits, reviews) made by others after I last opened that PR, and no badge when nothing changed or when the PR was never opened. Opening a PR MUST record the moment the data on screen was loaded as the new baseline; reading a stored copy MUST NOT record one.
- **FR-019**: The badge MUST be computed from the stored fetch data, so it is correct on opening the inbox with no network; changes I made myself MUST NOT count; the badge MUST clear once the PR has been opened. Inside the PR, the items that were new MUST be marked **New** (timeline, diff threads, side panel) until my next visit, where a visit lasts as long as openings are less than 30 minutes apart (a reload or Refresh stays in the same visit).
- **FR-020**: Replace feature 003's "no new badge" rule: the inbox MUST show the badge in both tabs, and the notification after the daily fetch (feature 003) MUST keep working as it does, counting new items by comparing fetches.

**Freshness and failure**

- **FR-021**: The detail MUST show when it was loaded from GitHub and have a **Refresh** that shows progress; opening a PR MUST load it from GitHub; when that fails it MUST show the last stored copy if one exists, with its time and a possibly-out-of-date notice.
- **FR-022**: A PR that is merged or closed (no longer tracked), gone or no longer accessible, a rate-limited load, a missing network on first load, and a partially loaded PR MUST each give a plain-words message with a next step and MUST NOT retry in a loop or show a stack trace or raw error.
- **FR-030**: The stored copy, the open baseline, viewed marks and done marks of a PR MUST be deleted when the PR is merged or closed or no longer appears in my fetched lists (at the next successful fetch, or when a load finds it merged or closed); a fetch that is partial or failed MUST delete nothing; only the diff layout choice is kept.
- **FR-023**: The detail MUST be read-only toward GitHub and git: no request that writes, no AI run, no clone, no worktree, no AI control shown. Only the app's own local database is written.
- **FR-024**: Text from GitHub (titles, comments, branch names, file paths, author names, diff content) MUST be treated as untrusted and never interpreted as markup or as a command.

**Quality and constraints**

- **FR-025**: All GitHub access MUST go through the single GitHub integration module, extended for these reads, with contract tests against recorded fixtures covering each shape this feature relies on (threads in all states, reviews, comments, commits, files of each kind, partial and rate-limited results); end-to-end tests MUST NOT reach the real GitHub API (Constitution XIV).
- **FR-026**: The new screens MUST use only the locked design system without changing any token or `design.md`, MUST meet WCAG 2.2 AA in both themes with full keyboard operation (including moving through threads and the panel), MUST work at 375, 768 and 1280 px without horizontal page scrolling, MUST pass the Hallmark gate with zero FAIL, and MUST meet the performance budget (LCP < 2.5 s, CLS < 0.1, INP < 200 ms). The one token change is the syntax colours of FR-031.
- **FR-027**: Visual baselines MUST cover the detail view (Conversation, Files changed with threads in each state, and each state in US5) and the inbox with badges, at 375, 768 and 1280 px in both themes where the theme changes the screen.
- **FR-028**: Schema changes MUST be made only through versioned migrations with a documented schema (Constitution XIII).
- **FR-029**: The detail MUST be reachable only from the machine it runs on, as the rest of the app (Constitution XIII).

**Syntax colouring**

- **FR-031**: Code in the Files changed diff (unified and split) MUST be coloured by syntax when the language is known from the file's extension (Groovy included): keywords, strings, numbers and constants, comments, and type or function names. Every colour MUST be a token with at least 4.5:1 on the added, removed, context and commented-line backgrounds in both themes. Colour carries no meaning of its own, and the text MUST stay exactly the file's text. A file of unknown language, or with a patch too large to colour quickly, is shown plain; on a PR of more than 50 files, so is every file that starts closed, to keep FR-013. A hunk that starts inside a multi-line comment or string MAY be coloured wrongly, as only the changed parts of the file are known. Comment suggestion blocks and the Resolve diffs are not coloured.

### Key Entities

- **PR detail**: The loaded state of one PR: header fields, description, timeline entries, files, threads, general comments, and the time it was loaded. A stored copy of the last load is kept locally while the PR is open and in my fetched lists, and deleted with its local marks when it is merged, closed or leaves them.
- **Timeline entry**: One item in the Conversation: general comment, submitted review (verdict, summary, number of line comments) or commit, with author, time and whether it is new.
- **Changed file**: One file of the PR: path, previous path when renamed, change type, added and removed lines, diff (or the reason there is none), viewed mark.
- **Review thread**: A conversation anchored to a file and line (or range, and side) with its comments in order and its state (unresolved, resolved, outdated).
- **General comment**: A PR conversation comment or the summary text of a submitted review, not tied to a line, with a local done mark.
- **Open baseline**: The moment the data I was shown was loaded the last time I opened a PR, plus the moment of the previous visit; comments, commits and reviews by others after the first are counted in the inbox badge, and after the second are marked **New** inside the PR.
- **Local marks**: Viewed marks on files and done marks on general comments, plus the diff layout choice; stored locally only.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a real network, a typical PR (up to 30 files and 50 comments) has its Conversation readable within 3 seconds of choosing "open in app", and a PR with 300 files has its file list usable within 5 seconds (measured by hand, quickstart B6). In automated runs against recorded responses the same two budgets are checked as upper bounds, and the page performance budget (LCP < 2.5 s, CLS < 0.1) is enforced by Lighthouse CI.
- **SC-002**: For the recorded PRs, 100% of review threads, general comments, reviews and commits appear exactly once with correct states; the unresolved count equals the inbox row's count for every recorded PR.
- **SC-003**: Every thread appears under its correct line, and every outdated thread appears at its file; verified over recorded PRs covering all three states.
- **SC-004**: The **new** badge matches the recorded changes exactly (kinds and counts) for opened PRs, never appears for never-opened PRs, clears after opening, and appears correctly with the network off.
- **SC-005**: 0 write requests reach GitHub, 0 AI runs and 0 git commands occur during any use of this feature, verified in tests.
- **SC-006**: 0 occurrences of the token in the browser, database, logs and error messages, and 0 cases where text from GitHub executes or changes the page structure, verified by automated checks with hostile sample content.
- **SC-007**: Every failure condition in User Story 5 and the edge cases shows a plain-words message with a next step and never a blank page, a raw error or a stack trace.
- **SC-008**: A first-time reader can go from the inbox to the list of unresolved threads of one of their PRs, and jump to the first one, in under 15 seconds without instructions.
- **SC-009**: The Hallmark gate reports 0 FAIL and 0 unwaived REFLEX, the accessibility check reports 0 violations in both themes, and the performance budget is met for the detail view in every state at all three widths.
- **SC-010**: Features 007 and 008 can add the AI run panel, findings and proposals into this view without changing any token or `design.md`, verified at the end of 007.

## Assumptions

- Feature 003's inbox, its states, its stored fetch data and the GitHub integration module are reused and extended; the inbox row only gains the active "open in app" and the **new** badge.
- The detail loads from GitHub when a PR is opened (so threads and comments are current) and keeps a stored copy for offline reading only while the PR is open and in my fetched lists. Merged and closed PRs are not kept or shown in the app. The badge is computed from what the daily fetch and manual Refresh store, compared with what was recorded the last time the PR was opened, so it needs no PR to be open.
- "Last opened" means the moment I open the PR detail with live data on screen; reading only the inbox row, or a stored copy, does not count. The baseline moves each time I open the PR; the **New** markers inside the PR are measured from the previous visit (a visit ends after 30 minutes without an opening).
- A PR I have never opened shows no activity badge. The notification after the daily fetch (feature 003) is separate and unchanged.
- Local marks (viewed, done, diff layout) are personal state of the single local user and are stored only in the local database; they never reach GitHub.
- The AI run panel, Review with AI, Resolve with AI, rule sets, models, Open in VS Code, keyboard shortcuts for findings and the worktree all belong to features 005 to 008; this feature shows no AI control. Basic keyboard operation of the view itself (reaching every control) is in scope.
- My own pending (draft) review on GitHub, replying, resolving, posting comments and applying suggestions are out of scope; they belong to features 007 and 008.
- Syntax colouring of the diff is required (FR-031).
- Fork PRs are readable exactly like others; the fork limits in decision D6 apply only to the fix flow in feature 008.
- A single local user; no accounts and no multi-user behavior.
- The existing project infrastructure (local database via Podman and Drizzle migrations, the single GitHub module, the quality pipeline, recorded GitHub fixtures) is reused and extended, not replaced.
