# Feature Specification: Design Foundation

**Feature Branch**: `002-design-foundation`

**Created**: 2026-12-10

**Status**: Draft

**Roadmap**: Feature 002 from docs/product.md: Design foundation (depends on 001).

**Input**: User description: "Feature 002 from docs/product.md: Design foundation". Roadmap intent: "Locked design system (tokens + design.md) suited to a dense, code-centric workbench; mock PR inbox screen."

## Clarifications

### Session 2026-12-10

- Q: What overall look should the design system aim for? → A: Let Hallmark propose 2–3 directions during the build; the user picks one before tokens are created.
- Q: Where should the mock PR inbox appear? → A: On the home page, replacing the placeholder, with a visible "sample data" marker until 003 connects real data.
- Q: How should the app choose between the light and dark theme? → A: Follow the operating system preference only, switching live; no in-app theme switch in this feature.
- Q: Should this feature already include a Hairline illustration on the inbox empty states? → A: Yes. Build the single wrapper component and one Hairline figure, shared by the inbox empty states (at most one per screen).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One locked design system for every later screen (Priority: P1)

As the developer, I get one complete, locked set of design tokens (color, typography, spacing, radius, shadow, motion) for a light and a dark theme, plus a `design.md` at the repository root that describes the system and how to use it. Every later feature (inbox, PR detail, AI run panel, Setup, Activity log) builds its screens from this system only, so the app looks like one product and restyling is a one-place change.

**Why this priority**: Constitution III requires the tokens and `design.md` to exist, created with Hallmark's build flow and locked, before any real screen is built. Features 003 to 009 all depend on it.

**Independent Test**: Open the token file and `design.md`; check that every token category exists in both themes, that the semantic roles listed in FR-004 to FR-007 exist, and that the automated contrast and raw-value checks pass. Delivers a usable, locked system even before the mock screen exists.

**Acceptance Scenarios**:

1. **Given** the repository after this feature, **When** I look for design values, **Then** I find exactly one token file (light theme plus a dark theme block) and one `design.md` at the root, and no second set of raw values anywhere.
2. **Given** the token set, **When** I look for the roles the product needs, **Then** I find tokens for surfaces and text, the three content sources (GitHub, AI suggestion, mine), diff lines (added, removed, context, highlighted line), CI states, review states, PR labels (draft, new, new changes since my review), focus, and destructive actions.
3. **Given** both themes, **When** the contrast check runs, **Then** every text/background pair and every state color used to convey meaning meets WCAG 2.2 AA.
4. **Given** `design.md`, **When** a later feature needs a value, **Then** `design.md` tells which token to use and states that tokens and `design.md` change only through a dedicated spec.
5. **Given** any screen or component in the repository, **When** the raw-value check runs, **Then** it finds no hardcoded color, font family, font size or spacing value outside the token file.

---

### User Story 2 - Mock PR inbox to prove the system on a real screen (Priority: P1)

As the developer, I open the app's home page and see the PR inbox exactly as feature 003 will ship it, filled with built-in sample data: the two tabs **My PRs** and **Awaiting my review**, dense rows with every field from product brief 6.1, and the inbox controls. This proves the system works for a dense, code-centric workbench before any GitHub data exists.

**Why this priority**: Tokens alone cannot show whether the system works for the product's densest, most-used screen. The mock replaces the placeholder home page and becomes the visual baseline that 003 connects to real data.

**Independent Test**: Start the app and open the home page with no GitHub connection and no database; switch tabs, use filter, search, sort and hide drafts on the sample data, and compare against `design.md`. Delivers a reviewable inbox screen.

**Acceptance Scenarios**:

1. **Given** the app is running, **When** I open the home page, **Then** I see the inbox with two tabs, **My PRs** selected by default, and a clear marker that the data is sample data.
2. **Given** the **My PRs** tab, **When** I read a row, **Then** it shows repository, PR number and title, branch, draft state, CI status, review state, number of unresolved threads, last updated time and, where applicable, a **new** badge.
3. **Given** the **Awaiting my review** tab, **When** I read a row, **Then** it shows repository, PR number and title, author, branch, draft state, CI status, review state, files changed, lines added and removed, last updated time and, where applicable, the **New changes since my review** label and a **new** badge.
4. **Given** the inbox, **When** I filter by repository, search by title or number, sort by last updated, or turn on hide drafts, **Then** the rows of the sample data update accordingly.
5. **Given** the inbox, **When** I look at the header, **Then** I see when data was last fetched and a **Refresh** button, and each row offers "open in app" and "open on GitHub" actions (inactive in this feature, see FR-016).
6. **Given** the sample data, **When** I scan the rows, **Then** every CI state, every review state, draft, new, and new-changes-since-my-review appear at least once, so every visual state is reviewable.

---

### User Story 3 - Every inbox state can be reviewed and tested (Priority: P2)

As the developer, I can open each non-default state of the inbox directly (loading, each empty reason, not connected, fetch failed) so that the states are designed now, reviewed in the Hallmark gate and covered by screenshots, rather than improvised in 003.

**Why this priority**: Product brief 6.1 requires empty states that explain why a list is empty. Designing them with the system now avoids an inconsistent retrofit, but the inbox is useful without them.

**Independent Test**: Open each state by its direct address and check its content, the screenshots at three widths and the accessibility check. Delivers reviewed states for 003 to reuse.

**Acceptance Scenarios**:

1. **Given** the app, **When** I open the empty state for "nothing open", "all repositories hidden or none selected" and "not connected", **Then** each explains in plain words why the list is empty and what I can do next.
2. **Given** filters that match no rows, **When** the list becomes empty, **Then** the empty message says no PR matches the filters and offers to clear them.
3. **Given** the loading state and the fetch-failed state, **When** I open them, **Then** loading shows the row layout without shifting the page when rows appear, and fetch-failed says what failed and offers retry.
4. **Given** any inbox empty state, **When** it is shown, **Then** it shows exactly one Hairline figure, through the single project wrapper, in token colors, loaded lazily and still when reduced motion is on; the loading and default states show no figure.

---

### User Story 4 - Comfortable in both themes, at every width, by keyboard (Priority: P2)

As the developer, I use the inbox in light or dark mode following my operating system setting, on a narrow window or a wide screen, with mouse or keyboard only, and it stays readable and usable.

**Why this priority**: The app is open several times a day next to an editor and terminal; dark mode, narrow windows and keyboard use are everyday conditions. Constitution VI and VII make them mandatory.

**Independent Test**: Switch the OS theme, resize to 375, 768 and 1280 px, and go through the inbox with the keyboard only; run the accessibility, visual and performance checks. Delivers a verified baseline for every later screen.

**Acceptance Scenarios**:

1. **Given** the OS is set to dark or light, **When** I open the app or change the OS setting while it is open, **Then** the app uses the matching theme without a flash of the other theme.
2. **Given** a 375 px wide window, **When** I view the inbox, **Then** rows reflow so repository, number, title, CI and review state stay readable with no horizontal page scroll.
3. **Given** keyboard only, **When** I tab through the inbox, **Then** I reach the tabs, every control and every row action in a logical order with a clearly visible focus indicator, and arrow keys move between tabs.
4. **Given** reduced motion is on, **When** any transition would play, **Then** it is replaced by an instant change.
5. **Given** Windows high-contrast (forced colors) mode, **When** I view the inbox, **Then** every state stays distinguishable, because no state is conveyed by color alone.

### Edge Cases

- Very long repository names, PR titles and branch names: truncated on one line without breaking the row layout, with the full value available on hover and keyboard focus and to screen readers.
- Large numbers (for example 120 unresolved threads, +12,345 / −9,876 lines, 300 files): formatted compactly and never pushing other fields out of the row.
- A PR with no CI configured: shows a neutral "no checks" state, not an error.
- A row that is a draft, has a new badge and has new changes since my review at the same time: all three labels fit and stay legible.
- Browser zoom or text size at 200%: content remains usable without loss of information (WCAG 1.4.4 and 1.4.10).
- OS theme changes while the app is open: the theme updates live.
- Relative times ("3 h ago"): the exact date and time are available on hover and focus.
- No network: the inbox mock and its fonts render fully, because nothing loads from third-party services.

## Experience & Feel *(mandatory)*

- **Audience**: A developer/QA engineer who opens the app several times a day between other work, next to an editor and terminal, to clear PR comments or review a PR before standup (product brief 3).
- **Intended emotional tone**: Calm, precise and trustworthy; a quiet workbench, not a dashboard. Dense enough to scan many PRs at once, with code-like elements (PR numbers, branches, line counts) set in a monospace face. Color is reserved for meaning (states, content source, diff), never decoration. The app has its own identity, not a copy of GitHub's styling (product brief 6.1.1).
- **Reference sites**: None given. During Hallmark's build flow, Hallmark proposes 2–3 visual directions that fit the tone above; the user picks one, and the chosen direction is recorded in `design.md`.

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

N/A. This feature makes no GitHub or git write, runs no Copilot CLI, calls no GitHub API and reads no credentials. The inbox uses built-in sample data only.

## Requirements *(mandatory)*

### Functional Requirements

**Design system**

- **FR-001**: The project MUST have exactly one token file defining color, typography, spacing, radius, shadow and motion tokens for a light theme, plus a dark theme block. All styling the app uses (utility classes and base component variables) MUST map to these tokens; no second set of raw values may exist (Constitution III).
- **FR-002**: The tokens MUST be created with Hallmark's build flow, which first presents 2–3 visual directions for the user to choose from; no token is created before the user has picked one. The tokens are then locked with Hallmark's "lock the system" step, producing `design.md` at the repository root.
- **FR-003**: `design.md` MUST describe the visual direction, every token and its purpose, the semantic roles in FR-004 to FR-007, type scale and density rules, and the rule that tokens and `design.md` change only through a dedicated spec.
- **FR-004**: The tokens MUST include three visually distinct content-source roles: content from GitHub, content suggested by the AI, and content I wrote or edited (product principle 2). Each role MUST be distinguishable by more than color alone (for example a label or marker), documented in `design.md`.
- **FR-005**: The tokens MUST include diff roles: added line, removed line, unchanged context, and highlighted (selected or commented) line, each readable in both themes.
- **FR-006**: The tokens MUST include state roles for CI (passing, failing, pending, no checks), review state (approved, changes requested, pending), PR labels (draft, new, new changes since my review), and destructive actions.
- **FR-007**: The typography MUST include a monospace face used for all text (the Wayfind direction sets the whole interface in one monospace family; amended on 2026-12-10 from "a proportional text face and a monospace face", decision recorded in research.md), served by the app itself, with no runtime dependency on third-party font services.
- **FR-008**: An automated check MUST verify AA contrast (4.5:1 for body text, 3:1 for large text and meaningful non-text elements) for every documented foreground/background pair in both themes, and MUST run in the existing CI pipeline.
- **FR-009**: An automated check MUST fail CI when a component or page contains a hardcoded color, font family, font size or spacing value outside the token file.
- **FR-010**: The theme MUST follow the operating system's light/dark preference, update live when it changes, and load without a flash of the wrong theme. This feature adds no in-app theme switch.
- **FR-011**: Every motion token MUST have a reduced-motion behavior; with reduced motion on, transitions become instant.
- **FR-012**: Base components used by the mock (tabs, buttons, inputs, select, toggle, badges/labels, tooltip, table or list rows) MUST take all visual values from the tokens, sourced in the constitution's order (existing project components, then 21st, then custom) (Constitution II).

**Mock PR inbox**

- **FR-013**: The home page MUST show the mock PR inbox in place of the placeholder page, with tabs **My PRs** (default) and **Awaiting my review**, filled from built-in sample data, and a visible marker that the data is sample data.
- **FR-014**: Rows MUST show the fields listed in product brief 6.1 for each tab (see User Story 2, scenarios 2 and 3), including the **Draft** label, the **new** badge and the **New changes since my review** label.
- **FR-015**: Filter by repository, search by title or number, sort by last updated, and hide drafts MUST work on the sample data.
- **FR-016**: The header MUST show the last-fetched time and a **Refresh** button; each row MUST offer "open in app" and "open on GitHub". In this feature these actions are visibly present but do nothing beyond a brief "not available yet" notice; no request leaves the machine.
- **FR-017**: The sample data MUST contain at least 12 PRs per tab and cover every CI state, review state and label from FR-006, long titles and names, large counts, and a row with all labels at once.
- **FR-018**: Each inbox state (default, loading, empty: nothing open, empty: all repositories hidden or none selected, empty: not connected, empty: no filter match, fetch failed) MUST be reachable by a direct address so it can be reviewed and screenshotted.
- **FR-019**: Empty states MUST explain why the list is empty and offer the next step, and MUST remain complete if the figure fails to load. This feature MUST deliver the single project wrapper component for Hairline figures and one Hairline figure, meaningful to an empty PR inbox, shown once on each inbox empty state. No other inbox state shows a figure; no screen shows more than one. The figure uses token colors, loads lazily, and is static under reduced motion (Constitution V).
- **FR-020**: The loading state MUST reserve the row layout so the page does not shift when rows appear.
- **FR-021**: Truncated values MUST expose the full value on hover, on keyboard focus and to assistive technology; relative times MUST expose the exact date and time the same way.

**Accessibility, layout and quality gates**

- **FR-022**: The inbox MUST meet WCAG 2.2 AA in both themes: full keyboard operation with visible focus, tabs operable with arrow keys, labelled controls, and no state conveyed by color alone (also in forced-colors mode).
- **FR-023**: The inbox MUST work at 375, 768 and 1280 px without horizontal page scrolling; at narrow widths rows reflow rather than hide required fields.
- **FR-024**: Visual baselines MUST cover the default inbox in both themes and every state from FR-018 at 375, 768 and 1280 px, replacing the placeholder baselines from feature 001.
- **FR-025**: The inbox and each of its states MUST pass the Hallmark gate with zero FAIL; every REFLEX MUST be fixed or waived with a written reason. Waivers left by feature 001 that deferred to this feature (missing spacing tokens, placeholder page) MUST be removed because their cause is resolved.
- **FR-026**: The inbox MUST meet the performance budget (LCP < 2.5 s, CLS < 0.1, INP < 200 ms) and pass the automated accessibility check with zero violations in both themes.

### Key Entities

- **Design token**: A named design value (category, name, light value, dark value, purpose). The only allowed source of visual values.
- **Semantic role**: A named meaning that maps to tokens: content source (GitHub, AI, mine), diff line kind, CI state, review state, PR label, focus, destructive.
- **Locked system (`design.md`)**: The document that records the direction, tokens, roles and usage rules; changes only through a dedicated spec.
- **Sample PR**: A built-in, fictional PR used by the mock: tab, repository, number, title, author, branch, draft flag, CI state, review state, unresolved thread count, files changed, lines added and removed, last updated, new flag, new-changes-since-my-review flag. Contains no real people, repositories or data.
- **Inbox state**: One of the screen states listed in FR-018.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The raw-value check finds 0 hardcoded color, font, size or spacing values outside the token file.
- **SC-002**: The contrast check reports 0 failures across all documented pairs in both themes.
- **SC-003**: At 1280 × 800, at least 10 PR rows are fully visible without scrolling on the default inbox.
- **SC-004**: At 375 px, 0 inbox states have horizontal page scroll, and every row shows repository, number, title, CI and review state.
- **SC-005**: The Hallmark gate reports 0 FAIL and 0 unwaived REFLEX for every inbox state at all three widths.
- **SC-006**: The automated accessibility check reports 0 violations for every inbox state in both themes, and every interactive element is reachable by keyboard with visible focus.
- **SC-007**: The inbox meets LCP < 2.5 s, CLS < 0.1 and INP < 200 ms in the existing performance check.
- **SC-008**: With reduced motion on, 0 animations or transitions play.
- **SC-009**: Feature 003 can ship the real inbox without changing any token or `design.md`, verified at the end of 003.

## Assumptions

- The mock inbox replaces the placeholder home page (confirmed in Clarifications), since the home page is the inbox in product brief 6.1; feature 003 later replaces the sample data with real data on the same screen and removes the sample-data marker.
- Theme follows the OS preference only (confirmed in Clarifications); a manual theme setting, if wanted, belongs to the Setup page in a later feature.
- Sample data is fictional and bundled with the app; it is not stored in the database and never sent anywhere.
- Inbox actions that need GitHub (Refresh, open in app, open on GitHub) are present for layout review but inactive until 003 and 004.
- The direct addresses for inbox states (FR-018) are a review and testing aid; 003 may keep or remove them.
- The fetch-failed state shows no figure in this feature, keeping one shared figure for the empty states; a dedicated error figure can come later.
- PR detail, AI run panel, Setup and Activity log screens are out of scope; their needs are covered only through the token roles (FR-004 to FR-006).
- The quality pipeline from feature 001 (visual, accessibility, performance, Hallmark gate in CI) is reused and extended, not replaced.
