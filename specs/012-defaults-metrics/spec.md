# Feature Specification: Defaults and success metrics

**Feature Branch**: `012-defaults-metrics`
**Created**: 2026-12-27
**Status**: Implemented; not yet tried with a real Copilot run
**Input**: Feature 012 from docs/product.md: Defaults and success metrics. Section 6.4 "Defaults" (default review verdict, language of AI drafts) and section 8 success metrics (D16, computed locally).

## User Scenarios & Testing

### User Story 1 - Language of AI drafts (Priority: P1)

I choose the language the AI writes in, once for everything and optionally per repository.

**Independent Test**: set a language, start a run, and check what the AI is asked to write in.

**Acceptance Scenarios**:
1. **Given** nothing was changed, **When** I run Review, Self-review or Resolve, **Then** the AI is asked exactly as before (English).
2. **Given** the default language is Vietnamese, **When** I run Review or Resolve, **Then** the AI is asked to write its comments, explanations and replies in Vietnamese.
3. **Given** a repository override, **When** I run on that repository, **Then** the override wins; removing it returns to the default.

### User Story 2 - Default verdict (Priority: P2)

The Submit dialog starts on the verdict I prefer.

**Acceptance Scenarios**:
1. **Given** a draft with no verdict chosen yet, **When** I open Submit, **Then** my default verdict is selected.
2. **Given** I already chose a verdict for this draft, **Then** my choice stays.
3. **Given** the default is not allowed (no comments: only Approve), **Then** an allowed verdict is selected, as today.

### User Story 3 - Success metrics (Priority: P3)

I see how the app is doing against the targets of section 8, on the Activity page.

**Acceptance Scenarios**:
1. **Given** recorded outcomes and replies, **Then** each metric shows its value, its target and how many cases it rests on.
2. **Given** no data, **Then** the metric says "No data yet", never 0%.

### Edge Cases

- A language is text I type; anything but letters, spaces, hyphens and brackets (max 40) is refused.
- A default verdict never submits anything; I still confirm in the dialog.
- Self-review findings are not counted in the metrics (they are never posted).

## Requirements

- **FR-001**: Setup has a **Defaults** section with the default verdict (Comment, Approve, Request changes; initially Comment), the default language (initially English) and per-repository language overrides.
- **FR-002**: The language applies to Review, Self-review and Resolve runs. With English the request to the AI is unchanged.
- **FR-003**: Code, rule titles and suggestion blocks are not translated.
- **FR-004**: The "also resolve thread" switch stays in Repositories.
- **FR-005**: The Activity page shows, read-only: (a) median time from the first Resolve run of a PR to its last reply sent (target ≤ 10 minutes); (b) share of AI review findings posted (≥ 50%); (c) share of posted findings not edited (≥ 70%); (d) share of AI review findings tied to one of my rules (≥ 70%).
- **FR-006**: Metrics are computed from data already stored; nothing new is recorded and nothing leaves the machine.

## Success Criteria

- **SC-001**: A language or verdict change takes effect on the next run or dialog, with no restart.
- **SC-002**: With untouched defaults, AI requests and the Submit dialog behave as before this feature.

## Assumptions

- "Time to clear a PR" starts at the first Resolve run, because the first time a PR was opened is not recorded.
- "Lightly edited" cannot be told apart from edited, so only unedited comments count.
- "Unintended pushes or comments" and "secrets in the browser" cannot be computed from local data and are not shown.
- The drafted review summary built by the app itself (not by the AI) stays in English.
- All-time figures; no date filter.
