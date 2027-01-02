# Feature Specification: Design Refresh

**Feature Branch**: `008-design-refresh`

**Created**: 2026-12-15

**Status**: Implemented (pending the user review of SC-009)

**Roadmap**: Feature 008 from docs/product.md: Design refresh (depends on 002, 004 and 007). Added to the roadmap by this feature; the former 008 (Resolve comments flow) and 009 (Activity log) move to 009 and 010.

**Input**: User description: "Design refresh of the whole app (inbox, PR review, setup, drafts). The current all-monospace UI is hard to read. Direction A 'Sky' from the mockups reviewed on 2026-12-15: Figtree and JetBrains Mono, black and white with pastel colours, light and dark with an in-app toggle, an airy product look, and a PR review screen with margin notes."

> **Changed by feature 015** (specs/015-desktop-ui-fixes/spec.md). Notes no longer sit in a margin: they are under their line at every width and in both layouts, so User Story 2, FR-017, FR-018, FR-020, FR-023, FR-024 and FR-025 hold without the margin, the thin line, the bracket and the "stay in view" rule. An outdated thread is at the end of its file. FR-015 is replaced by 015 FR-003, FR-007 and FR-008 (a fixed-size instruction box, one dropdown for the rule sets), and the file list of FR-022 is a folder tree (015 FR-005). FR-016 still holds.

## Clarifications

### Session 2026-12-15

These were decided by the user while reviewing three mockups of the PR review screen (private artifact "GithubSanctum: 3 UI directions"). The user chose direction A, **Sky**.

- Q: Why change the look? → A: The text is hard to read. Today the whole interface, including long comments and AI explanations, is set in one monospace face at small sizes with bold headings.
- Q: Which typefaces? → A: **Figtree** for all reading and interface text, **JetBrains Mono** for code, file names and branches. Chosen from a side-by-side comparison of 11 proportional and 6 monospace faces.
- Q: How large should text be? → A: As large as is comfortable to read: comment and AI prose 18px, code 16px, interface text 16px, nothing under 14px, PR title 32px.
- Q: Which colours? → A: Black and white as the main tone. Every other colour is a pastel, with black text on pastel fills. Direction A marks the AI in pastel sky blue.
- Q: Light, dark, or both? → A: Both, with an in-app toggle that remembers the choice. The first visit follows the operating system.
- Q: What should the look feel like? → A: Light and airy, like a modern product interface: white surfaces, a very light grey side rail, hairline borders, soft shadows, rounded corners, pill-shaped chips and small pastel avatars. The user shared a screenshot of an AI-agents product site for the feeling only.
- Q: How should comments and AI findings be placed on the code? → A: In a margin beside the diff, level with their lines and joined to them by a thin line, with the AI review form reduced to one toolbar row so the diff is on the first screen. A comment on several lines marks the whole range and says "Lines 9 to 10".
- Q: Where does "Drafts of closed pull requests" belong? → A: In the inbox, as product.md describes, not in the main navigation. This is how the app already works, so nothing moves; it is recorded here so the user can reverse it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Read everything comfortably (Priority: P1)

As the reviewer, I read pull request titles, descriptions, review comments, AI explanations and code on every screen of the app, and the text is large, well spaced and easy on the eye. Reading text is set in a friendly proportional face, code is set in a clear monospace face, and colour is calm: black and white, with soft pastel fills only where something has a meaning.

**Why this priority**: Hard-to-read text is the reason for this feature. It affects every screen, so it is the base the other stories stand on.

**Independent Test**: Open the inbox, a PR conversation, a PR's changed files, the drafts page and each Setup section in both themes. Check face, size and weight of every kind of text, and the contrast of every text and fill pair. Delivers a readable app even without the new review layout.

**Acceptance Scenarios**:

1. **Given** any screen, **When** I read titles, labels, buttons, comments, AI explanations and form text, **Then** they are set in the proportional face, and **When** I read code, diffs, file paths, branch names and commit ids, **Then** they are set in the monospace face.
2. **Given** a comment, an AI explanation or a PR description, **When** I measure it, **Then** its text is 18px; interface text and code are 16px; the PR title is 32px; and no text anywhere is smaller than 14px.
3. **Given** a line of code longer than the space beside it, **When** I read the diff, **Then** the line wraps, keeps its indentation, and is never cut off with an ellipsis.
4. **Given** any state shown with colour, **When** I look at it, **Then** a chip or badge (passing or failing checks, pending, unresolved, labels, the AI mark) is a light pastel with near-black text, the added and removed lines of the diff and the background of an AI note follow the large-area rule of FR-005, and each of them also carries its icon or shape and its word.
5. **Given** the main call to action on a screen (for example Submit review), **When** I look at it in the light theme, **Then** it is a black button with white text, and in the dark theme a white button with black text.

---

### User Story 2 - Review with notes in the margin (Priority: P1)

As the reviewer, I open a PR's changed files and see the code wide in the centre, with every comment thread, AI suggestion and comment of mine in a margin on the right, level with the line it is about and joined to it by a thin line. I can tell at a glance which code each note refers to, including notes about several lines.

**Why this priority**: This is the screen where the reviewer spends the most time, and where the current layout hides the code: the AI review form fills the first screen and the thread list sits far from the lines it discusses.

**Independent Test**: Open a PR with a mix of GitHub threads, AI findings and my own comments, including one note about two lines and two notes close together. Check the first screen, the placement and linking of every note, and the layout at the three narrow widths. Delivers the new review experience on the existing data.

**Acceptance Scenarios**:

1. **Given** a PR's changed files at 1280×800 or 1440×900, **When** the screen loads, **Then** the AI review controls take one toolbar row (model, rule sets, instruction, Review with AI), the options that apply only sometimes (the choice about earlier findings, limiting to some files, the run status) sit on a second line of the same bar, and the first changed line of the first file is visible without scrolling.
2. **Given** a note about one line, **When** I look at the margin, **Then** the note sits level with that line, a thin line joins them, both carry the same number, and the note says "Line 9".
3. **Given** a note about lines 9 and 10, **When** I look at the code, **Then** both lines have a bar on their left edge, a bracket on the right edge spans exactly those two lines, the thin line starts at the middle of the bracket, and the note says "Lines 9 to 10".
4. **Given** two notes about lines close together, **When** the second would overlap the first, **Then** it moves down just far enough to clear it, and its thin line still reaches its own line; no note is ever hidden or overlapped.
5. **Given** a note, **When** I hover over it or move keyboard focus into it, **Then** its line or whole range is highlighted; **When** I hover over or focus a line that has a note, **Then** the note is highlighted too.
6. **Given** a note, **When** I read it, **Then** it shows its source (GitHub with a square, AI suggestion with a diamond, mine with a circle), the source word, its state (for a GitHub thread: Unresolved, Resolved or Outdated; for an AI finding: its severity and the rule it came from) and every action I have today (for example edit, dismiss, delete with a reason, save as a rule, reply, resolve).
7. **Given** a window narrower than 1360px, **When** the screen loads, **Then** the file list collapses to a **Files (n)** button (n is the number of changed files) that opens the list; **Given** a window narrower than 1024px, **Then** notes fold under the hunk they belong to, in line order, without thin lines but with their numbers.
8. **Given** a thread whose line is no longer in the diff (outdated, or its file was removed), **When** I look at that file, **Then** the thread is still shown in the file's margin, labelled Outdated, without a thin line.
9. **Given** I start a comment of my own on a line, **When** the form opens, **Then** it opens in the margin level with that line, with the same actions as today.
10. **Given** a note about a range taller than the screen, **When** I scroll through the range, **Then** the note stays in view while any part of its range is on screen.

---

### User Story 3 - Choose light or dark in the app (Priority: P2)

As the reviewer, I switch between the light and dark theme with a control that is always on screen, and the app remembers my choice.

**Why this priority**: The app followed only the operating system setting until now. People read code for long stretches and want to pick the theme that suits the room and the hour, but the app is fully usable with the system choice alone.

**Independent Test**: Open the app with the system set to light, switch to dark, reload and reopen the browser; then change the system setting and check that the saved choice still wins.

**Acceptance Scenarios**:

1. **Given** I have never chosen a theme, **When** I open the app, **Then** it follows the operating system setting, and follows it live when the setting changes.
2. **Given** any screen, **When** I use the theme toggle in the top navigation, **Then** the whole screen switches at once without a reload, and the toggle shows which theme is active and can be used with the keyboard.
3. **Given** I chose a theme, **When** I reload the page or return another day, **Then** the same theme is used from the first paint, with no flash of the other theme, even if the operating system setting differs.
4. **Given** the browser cannot store my choice, **When** I use the toggle, **Then** it still works for that visit and the next visit falls back to the system setting, with no error shown.

---

### User Story 4 - Find my way around the whole app (Priority: P2)

As the reviewer, I move between the inbox and Setup from a slim navigation bar present on every page, and every screen of the app looks like it belongs to the same product.

**Why this priority**: Today each page has only a "Back to inbox" link and the inbox has no general way into Setup. A shared bar and a consistent surface style make the app feel finished, but each screen works without them.

**Independent Test**: Visit the inbox, a PR, the drafts page and every Setup section, and check the navigation bar, the current-page mark, and the look of lists, forms, dialogs, notices and empty states.

**Acceptance Scenarios**:

1. **Given** any page, **When** I look at the top, **Then** I see the product name and its small mark, links to **Inbox** and **Setup**, and the theme toggle, and the page I am on is marked in a way that does not depend on colour alone.
2. **Given** the inbox has drafts of closed pull requests, **When** I look at the inbox header, **Then** the link "Drafts of closed PRs" is there as before, and the navigation bar has no Drafts item.
3. **Given** a window 375px wide, **When** I look at the top, **Then** the navigation bar still fits on one row.
4. **Given** any screen, state or notice of the app (inbox rows and tabs, loading, empty, failed and not-connected states, PR conversation, review dialogs, drafts page, each Setup section), **When** I look at it, **Then** it uses the same fonts, colours, hairline borders, soft shadows, rounded corners, chips and avatars, and shows the same content, routes and controls as before.

---

### User Story 5 - The design system stays one locked source of truth (Priority: P2)

As the developer, I find the new look recorded once, in the token file and in `design.md`, re-locked by this spec, so later features take their values from there and the automated design checks still protect them.

**Why this priority**: Constitution III allows tokens and `design.md` to change only through a dedicated spec. This is that spec; without it the refresh cannot be merged.

**Independent Test**: Read the token file and `design.md`; run the raw-value check, the contrast check and the Hallmark gate. Delivers a documented, enforceable system.

**Acceptance Scenarios**:

1. **Given** the repository after this feature, **When** I look for design values, **Then** there is still exactly one token file with a light theme and a dark theme, and `design.md` describes the new faces, sizes, colour roles, surfaces, theme toggle and margin-note layout.
2. **Given** `design.md`, **When** I read its type and theme sections, **Then** it states that it replaces feature 002's rules that everything is monospace and that the theme follows only the operating system.
3. **Given** any component or page, **When** the raw-value check runs, **Then** it finds no colour, font family, font size or spacing value outside the token file.
4. **Given** both themes, **When** the contrast check runs, **Then** every documented text and fill pair, including black text on each pastel, meets WCAG 2.2 AA.

---

### Edge Cases

- A note is taller than the code beside it: later notes move down, and the file's section grows so nothing overlaps the next file.
- A very long range (for example 40 lines) runs past the screen: the bracket and bar still span the whole range, and the note stays in view while any part of the range is on screen.
- Two notes about the same line: both keep their own numbers and thin lines, stacked in the order they were written.
- A file with no notes: no margin is drawn, and the code uses the full width.
- A very long single line, a minified file, or a long word: the line wraps anywhere it must so the page never scrolls sideways.
- The user zooms to 200% or enlarges text only: content reflows with no loss and no sideways scrolling of the page.
- A font fails to load or the network is absent: a fallback face keeps the layout intact, with no layout jump beyond the performance budget.
- Windows high-contrast (forced colours) is on: every state keeps its icon, shape, word and a visible border, so nothing relies on a fill that disappears.
- Reduced motion is on: hover highlights, theme changes and any line drawing happen at once.
- Long PR titles, repository names and branch names in the inbox still truncate with an ellipsis, with the full value on hover and keyboard focus, as today.
- A person without a recognisable name (a bot or a deleted account): the avatar shows a neutral initial and the login stays as text.
- The keyboard shortcuts of the review screen (feature 007) still work and still show their visible focus.

## Experience & Feel *(mandatory)*

- **Audience**: Me, one developer who reviews many pull requests and reads long comments, AI explanations and diffs for hours at a time. I want to understand a comment and the code it points at in one look, and never squint.
- **Intended emotional tone**: Calm, airy and clear; quietly confident. A product interface, not a terminal. Soft pastel colour appears only where it means something (added, removed, pending, AI), against a black and white base.
- **Reference sites**: None to copy. The user shared a screenshot of an AI-agents product site on 2026-12-15 for the feeling only (white surfaces, hairline borders, soft shadows, light type, pill chips). Its brand, name, logo, wording and pictures are not used.

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

N/A. This feature changes presentation only. It adds no GitHub or git write, runs no Copilot CLI, and changes nothing about what is previewed before a write, what the AI may propose, or what is logged (Constitution XI to XV are unaffected). The only new stored value is the chosen theme, kept in the browser; it is not a credential and is not sent to the server.

## Requirements *(mandatory)*

### Functional Requirements

**Type**

- **FR-001**: Titles, labels, buttons, navigation, descriptions, comments, AI explanations and form text MUST be set in one proportional face (Figtree). Code, diffs, file paths, branch names and commit ids MUST be set in one monospace face (JetBrains Mono). No other face MAY be used. Both MUST be open-licence and served by the app itself, with no network request for fonts at run time.
- **FR-002**: Comment, review-note and AI-explanation prose MUST be 18px. Interface text (labels, buttons, navigation, lists) and code MUST be 16px. The PR title MUST be 32px. No text anywhere MAY be smaller than 14px, including badges, line numbers, status letters and meta text. Only regular and medium weights MAY be used.
- **FR-003**: Lines of code in a diff MUST wrap and keep their indentation; they MUST NOT be cut off with an ellipsis. Inbox titles, repository names and branches MUST keep today's behaviour: one line with an ellipsis, and the full value on hover and keyboard focus.
- **FR-004**: Every screen MUST reflow at 200% zoom and with text-only enlargement, with no loss of content and no sideways scrolling of the page, and MUST work at 375px, 768px and 1280px wide.

**Colour and surfaces**

- **FR-005**: The page, text, borders and primary actions MUST use neutral black, white and grey with no tint of hue; the one exception is the edge line and thin line of an AI note, which use a stronger sky blue. Every other colour MUST be a pastel. On small fills (chips, badges, markers, avatars, buttons) the pastel is light in both themes and the text on it MUST be near-black. Large areas (diff lines, the background of an AI note) MUST be a pale pastel in the light theme and a deep tint of the same hue in the dark theme, with the theme's normal text colour on them, so a large bright area never glares at night. Pastel MUST NOT be used as text colour on the page background.
- **FR-006**: Every role from feature 002 (content sources, diff lines, CI states, review states, PR labels, destructive) MUST keep its meaning and gain a pastel fill. At least: added lines and passing = pastel green; removed lines and failing = pastel pink; pending and unresolved = pastel butter yellow; AI suggestion = pastel sky blue. Each role MUST still carry its icon or shape and its word, and its border MUST show in forced-colours mode, so it is never shown by colour alone.
- **FR-007**: The primary action on a screen MUST be a black fill with white text in the light theme and a white fill with black text in the dark theme. Secondary actions MUST be white with a hairline border and a soft shadow.
- **FR-008**: Surfaces MUST be: a white page, a very light grey rail for the file list and the Setup navigation, hairline borders, soft shadows only under raised surfaces (cards, toolbars, selects, secondary buttons), corners rounded 8 to 12px, and the pill shape only for chips, tabs and badges. People MUST be shown with a small pastel avatar of their initial, never a picture loaded from another site.
- **FR-009**: Every documented text and fill pair, in both themes, MUST meet WCAG 2.2 AA (4.5:1 for text, 3:1 for large text and meaningful non-text elements), and the automated contrast check MUST cover the new pairs.

**Theme**

- **FR-010**: The app MUST offer a light and a dark theme and a toggle for them on every page, in the top navigation. The toggle MUST show the active theme, work with the keyboard and be announced to assistive technology with its state.
- **FR-011**: Before the user has chosen, the theme MUST follow the operating system setting and update live. After the user chooses, the choice MUST be remembered in this browser across reloads and visits and MUST override the system setting.
- **FR-012**: The right theme MUST be on screen from the first paint, with no flash of the other theme. If the choice cannot be stored or read, the app MUST fall back to the system setting without an error.

**Shell and screens**

- **FR-013**: Every page MUST show a slim top navigation with the product name and its small mark (a diamond, a square and a circle, the three source shapes), **Inbox**, **Setup** and the theme toggle; the bar scrolls away with the page and is not sticky; the current page MUST be marked in a way that does not depend on colour alone; at 375px it MUST fit on one row. The link "Drafts of closed PRs" MUST stay in the inbox header, shown only when there are drafts, and MUST NOT be added to the navigation.
- **FR-014**: The refreshed look MUST be applied to every screen and state of the app: the inbox and its states, the PR conversation and changed files, the review controls, draft comments, dialogs and notices, the drafts page, and every Setup section. Content, routes, controls, ids and test hooks MUST NOT change. The existing Hairline figures MUST stay, one per screen at most, in token colours.

**Review layout**

- **FR-015**: On a PR's changed files, the AI review controls MUST fit one toolbar row (model, rule sets, instruction, Review with AI) at 1024px and wider; the options that appear only sometimes (the choice about earlier findings, limiting to some files, the run status) MAY sit on a second line of the same bar, and every option available today (including the character count and the links to Setup) MUST stay reachable from it. Below 1024px the toolbar MUST wrap onto several rows.
- **FR-016**: At 1280×800 and 1440×900 the first changed line of the first file MUST be visible without scrolling, with the page header, navigation and toolbar above it.
- **FR-017**: In the unified diff layout, every comment thread, AI suggestion and comment of mine MUST appear as a note in a margin to the right of the code, level with the first line it refers to. In the split (two-column) layout, notes MUST stay under the line they refer to, as today. When a note would overlap the one above, it MUST move down just far enough to clear it. A note MUST NOT be hidden or overlap another.
- **FR-018**: Each note MUST be joined to its line or range by a thin line and carry the same number as the marker on the code, and MUST show its source with the shape and word from feature 002 (GitHub: square, AI suggestion: diamond, mine: circle). The changed-files screen MUST show a small legend of the three source marks with their words.
- **FR-019**: Hovering over or focusing a note MUST highlight its lines, and hovering over or focusing a line that has a note MUST highlight the note. The highlight MUST NOT depend on colour alone.
- **FR-020**: A note about one line MUST be labelled "Line N". A note about several lines MUST mark every line of the range with a bar on the left edge, show a bracket on the right edge spanning exactly the range with the thin line leaving its middle, be labelled "Lines N to M", and highlight the whole range on hover and focus.
- **FR-021**: Every action available on a note today MUST remain available, with its current result and confirmation. For GitHub threads this includes the Unresolved, Resolved and Outdated states, replying and resolving; for AI findings and my own comments it includes severity, rule, edit, dismiss, delete with a reason, save as a rule, suggest a change and the "edited by you" mark. The existing list of threads with its Unresolved and All filter MUST remain reachable.
- **FR-022**: Below 1360px wide the file list MUST collapse to a **Files (n)** button, n being the number of changed files, that opens it and can be used with the keyboard. Below 1024px notes MUST fold under the hunk they belong to, in line order, keeping their numbers and dropping the thin lines.
- **FR-023**: A note whose line is no longer in the diff MUST stay reachable in its file's margin, labelled Outdated, without a thin line.
- **FR-024**: The keyboard shortcuts and focus order of the review screen MUST keep working, notes MUST be reachable by keyboard in line order, and focus MUST always be visible. The form for writing my own comment on a line SHOULD open in the margin level with that line (**deferred**: it opens under the line, full width, as today; the note it creates then moves to the margin. Reason: the form has no range for `MarginLayout` to measure until it is saved, and it is a SHOULD).
- **FR-025**: For a range taller than the screen, the note SHOULD stay in view while any part of its range is on screen.

**Design system and quality gates**

- **FR-026**: The token file and `design.md` MUST be updated and re-locked by this feature to describe the new faces, sizes, colour roles, surfaces, theme toggle and margin-note layout, and MUST state that this replaces feature 002's rule that all text is monospace (its FR-007) and that the theme follows only the operating system (its FR-010). There MUST still be exactly one token file, and no value outside it.
- **FR-027**: The existing automated checks MUST pass after the refresh: the raw-value check, the contrast check, the Hallmark gate with zero FAIL and every REFLEX fixed or waived with a reason, the accessibility check, the end-to-end tests, and visual regression at 375px, 768px and 1280px. Visual baselines MUST be regenerated as an intended change, in both themes for the key screens. No behaviour test MAY be edited to make it pass; the only tests that change are those that assert a rule this feature replaces (for example that diff code never wraps) and those whose list of controls grows because this feature adds controls (the Tab-order test gains the navigation's stops); they are listed in plan.md, and each is rewritten to assert the replacement rule or the longer list, never loosened. The inbox rule of at least 10 rows on a 1280×800 screen (feature 003) is not replaced, and its test stays unchanged.
- **FR-028**: The key pages MUST keep the performance budget (largest paint under 2.5 seconds, layout shift under 0.1, input response under 200 ms), and loading the fonts MUST NOT cause a visible layout jump.
- **FR-029**: Every animation, highlight and theme change MUST have a reduced-motion fallback in which it happens at once.

### Key Entities

- **Theme choice**: the reader's selected theme (light or dark), or none, in which case the system setting applies. Kept in this browser only.
- **Margin note**: one comment thread, AI suggestion or comment of mine, shown beside its code. Its attributes are its source, its number, its first and last line, its state or severity, and its actions.
- **Line range**: the first and last line a note refers to; one line or several.
- **Colour role**: a meaning (added, removed, passing, failing, pending, unresolved, AI suggestion and the rest of feature 002's roles) with a pastel fill, an icon or shape, and a word.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On every screen in both themes, each kind of text in the type scale (title, comment and AI prose, interface text, code, meta) measures its specified size, and 0 text measures under 14px.
- **SC-002**: On a PR's changed files at 1280×800 and 1440×900, the first changed line of the first file is visible without scrolling (today it is not: the AI review form fills the first screen).
- **SC-003**: In the sample PR with notes on one line, on two lines and on neighbouring lines, 100% of notes sit level with their line or are moved down only to clear the note above, 0 notes overlap, and 0 notes are hidden.
- **SC-004**: 100% of documented text and fill pairs meet WCAG 2.2 AA in both themes, and the accessibility check reports 0 violations on the inbox, a PR and Setup.
- **SC-005**: The theme switches in one action with no reload, the choice survives a reload and a new browser session, and 0 of the page loads in the end-to-end tests show the wrong theme at first paint.
- **SC-006**: At 375px, 768px and 1280px and at 200% zoom, 0 screens scroll sideways.
- **SC-007**: The project's automated design checks report 0 failures on every page, 0 design values are found outside the single token file, and 0 behaviour tests were edited to pass (tests of a replaced rule are rewritten, as FR-027 and plan.md list).
- **SC-008**: The key pages still meet largest paint under 2.5 seconds, layout shift under 0.1 and input response under 200 ms.
- **SC-009**: Side by side with the current screens on the same PR, the user confirms that the new screens are easier to read, which is the reason for this feature.

## Assumptions

- **Out of scope**: any new product behaviour, data or route; new or changed Hairline figures; navigation items beyond Inbox and Setup; themes beyond light and dark; user-adjustable font or size settings; the mockup's top-navigation items that do not exist in the app.

- Direction A (**Sky**) is the chosen direction; the Peach and Lilac mockups are discarded. The mockups are a reference for the look only; the real screens are built from the project's own components and tokens.
- The UI foundation is unchanged (Constitution II): no new UI library. Figtree and JetBrains Mono are open-licence and served by the app, as the current face is.
- **Drafts of closed PRs** stays a link in the inbox header, as product.md describes and as the app does today. This is an assumption the user can reverse; if they do, the navigation gains a third item.
- The navigation bar is new but holds only the two places that exist (Inbox and Setup). It is not a place for new features.
- The theme toggle has two states, light and dark. There is no third "follow the system" option after a choice is made; clearing the browser's saved data returns to the system setting.
- The unified/split diff layout setting stays. The margin belongs to the unified layout; in the split layout two code columns plus a margin would leave about 30 characters per column at 16px, so notes stay under their line there.
- The saved theme lives only in the browser. There is no account, no server storage and no database change.
- Avatars show one initial on a pastel circle, taken from the GitHub login, so no image is fetched from another site and the local-first rule holds.
- Product behaviour, data, routes, the order of content on a page, wording and test hooks do not change. The only wording added is the new labels (Files, Lines N to M, the theme toggle).
- Existing visual baselines will differ everywhere; regenerating them is part of this feature, not a regression.
- The inbox keeps showing at least 10 rows on a 1280×800 screen (feature 003, SC-003). The larger text and the new bar are fitted into compact rows (the bar 3rem, a row at most 3.75rem) rather than relaxing that rule; if that proves impossible, the user decides before any test changes.
- The roadmap in docs/product.md is amended by this feature: Design refresh is inserted as 008, Resolve comments flow becomes 009 and Activity log becomes 010, and a decision (D23) records it.
- Depends on 002 (tokens and the checks), 004 (PR detail) and 007 (review draft and AI findings), all merged.
