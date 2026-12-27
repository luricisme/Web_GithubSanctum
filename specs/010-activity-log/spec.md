# Feature Specification: Activity Log

**Feature Branch**: `010-activity-log`

**Created**: 2026-12-27

**Status**: Implemented

**Roadmap**: Feature 010 from docs/product.md: Activity log (depends on 007 and 009). Sections 6.4 (rule stats) and 6.5; decisions D20, D23; constitution XI, XIII, XV.

**Input**: User description: "Feature 010 from docs/product.md: Activity log. Full activity log page (6.5): chronological, read-only list of every write action, showing what, where, when, and which AI proposal or finding it came from; filterable by repository and type. Plus rule stats (6.4): per rule, how many findings it produced, how many were posted and how many were deleted, by reason. Earlier features already record the entries."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See everything the app wrote (Priority: P1)

As the owner of the app, I open **Activity** from the top navigation and see every write the app performed for me, newest first, so I can check what went out under my name and where it came from.

**Why this priority**: Constitution XI requires every write to be auditable; today the entries are stored but cannot be read.

**Independent Test**: With a database holding one entry of each kind, open the page and check that each row shows what, where, when, source and result, and that its links lead to the right pull request.

**Acceptance Scenarios**:

1. **Given** recorded writes, **When** I open Activity, **Then** they are listed newest first, grouped by day, each with time, type, description, repository and PR number, source (run and model, proposals, or "by hand") and result.
2. **Given** an entry for a pull request, **When** I follow its PR link, **Then** the PR opens in the app; where the entry holds a GitHub address, a second link opens it on GitHub.
3. **Given** a failed write (for example a commit that was not pushed), **When** it is listed, **Then** it is marked **Failed** in words, not by colour alone, with the recorded reason.
4. **Given** no entries yet, **When** I open Activity, **Then** an empty state says that writes will appear here.
5. **Given** more entries than one page, **When** I choose **Older**, **Then** the next older entries are shown, and **Newer** brings me back.

### User Story 2 - Filter by repository and type (Priority: P2)

I narrow the list to one repository, one type, or both.

**Why this priority**: The log grows with daily use; without filters a specific write is hard to find.

**Independent Test**: With entries for two repositories and several kinds, apply each filter and check that only matching rows remain and that the filtered view survives a reload.

**Acceptance Scenarios**:

1. **Given** entries for several repositories, **When** I pick a repository, **Then** only its entries are listed; the choice offers only repositories that have entries.
2. **Given** a type filter (**Commits and pushes**, **Reviews**, **Replies**, **Resolved threads**, **On this machine**), **When** I pick one, **Then** only entries of that type are listed. **All** is the default.
3. **Given** filters that match nothing, **Then** the page says so and offers **Clear filters**.

### User Story 3 - See which rules are noisy (Priority: P3)

In **Setup → Rule sets**, I see for each rule how many findings it produced, how many I posted, fixed or deleted (and why), so I can fix or drop noisy rules.

**Why this priority**: It improves future reviews but nothing depends on it.

**Independent Test**: With findings of one rule that were posted, deleted with each reason, fixed and still in a draft, check the rule's counts.

**Acceptance Scenarios**:

1. **Given** findings recorded for rules, **When** I open the stats, **Then** each rule shows: produced, posted, fixed, deleted (split into wrong, not relevant, duplicate, too minor, no reason), and not sent.
2. **Given** a finding I deleted and then restored, **Then** it is not counted as deleted.
3. **Given** a rule with no findings, **Then** it is shown as having none, not as an error.
4. **Given** findings of a rule I have since renamed or deleted, **Then** they are listed under the name they had, marked "no longer in your rule sets".

### Edge Cases

- The local database is not reachable: the page says so and how to fix it; no partial or invented data.
- An unknown filter value or page position in the address: treated as not set.
- Entries of a PR that was merged or closed: still listed; the PR link may then say the PR is not available, so the GitHub link remains where recorded.
- One finding has several recorded outcomes (for example fixed, then its draft discarded): it is counted once; posted wins over fixed, fixed over anything else, otherwise the latest.
- Findings based on no rule are not part of rule stats.

## Experience & Feel *(mandatory)*

- **Audience**: the single local user, checking after the fact.
- **Intended emotional tone**: calm, factual, scannable.
- **Reference sites**: None; follows the app's `design.md`.

## Safety & Permissions *(mandatory)*

N/A: this feature only reads the local database. It writes nothing to GitHub or git, runs no Copilot CLI and calls no external service. Entries and stats hold no token, comment text or path outside the repository; the page must not show local folder paths that an entry's details may hold.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The app MUST provide an Activity page reachable from the top navigation.
- **FR-002**: It MUST list every recorded entry, newest first, with time, type, description, repository, PR number when there is one, source and result.
- **FR-003**: It MUST be read-only: no edit, delete or clear.
- **FR-004**: It MUST show at most 50 entries at a time, with a way to reach all older ones.
- **FR-005**: It MUST filter by repository and by type, alone or together, and keep the filters in the page address.
- **FR-006**: Each write kind of constitution XI that the app performs (commit and push, review posted, pending review removed, reply, PR comment, thread resolved) MUST appear; local actions already recorded (clone, worktree, quick check) MUST appear under **On this machine**.
- **FR-007**: It MUST never display the raw stored details of an entry; only a failure reason and a commit link are taken from them.
- **FR-008**: Rule stats MUST count, per rule (rule set name and rule title as recorded with the finding), produced, posted, fixed, deleted by reason, and not sent (dismissed, replaced, left unposted, or still in a draft).
- **FR-009**: Both views MUST work offline, from local data only.
- **FR-010**: Both MUST meet WCAG 2.2 AA with keyboard access.

### Key Entities

- **Activity entry** (exists): one recorded write or local action.
- **Finding outcome** (exists): what became of one AI finding, with rule and reason.
- **Rule stat** (derived, not stored): counts per rule.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: I can find any write of the last week, filtered by repository and type, in under 30 seconds.
- **SC-002**: 100% of recorded entries are reachable on the page.
- **SC-003**: For every rule, produced equals posted + fixed + deleted + not sent.
- **SC-004**: The page is ready within 1 second with 10,000 entries.

## Assumptions

- No new recording is needed; if planning finds a write that is not recorded, adding that record is in scope.
- "Activity" joins Inbox and Setup in the top navigation (amends D23's list; `docs/product.md` updated in the same change).
- Entries are kept for as long as the local database; no retention limit or export in v1.
- Rule stats cover all time; no date range or repository filter in v1.
- Findings are matched to rules by recorded names, so renaming a rule starts a new row.
