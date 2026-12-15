---
description: "Task list for Feature 008: Design Refresh"
---

# Tasks: Design Refresh

**Input**: Design documents from `/specs/008-design-refresh/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (tokens, palette, theme-persistence, margin-notes), quickstart.md

**Tests**: REQUIRED by the constitution (VIII): every user story has tests, and every page ends with the Hallmark sloplint, accessibility and visual-regression tasks (Phase 8). Within a story, write the tests first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story: US1 and US2 (P1), US3, US4 and US5 (P2).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: Which user story the task belongs to (US1 to US5); Setup, Foundational and Polish tasks have none
- Paths are from the repository root (single Next.js project, `src/` and `tests/`, per plan.md)
- Rules for every task: no hardcoded colour, font, size or spacing outside `src/styles/tokens.css` (`npm run check:tokens`); no new dependency; content, routes, ids, labels and test hooks do not change; no existing behaviour test is edited except the ones plan.md lists as asserting a replaced rule; fixtures use invented names only (constitution XV)

## Shape of the work

The risk sits in two places, so they come first. **T001** proves that notes can be lifted into a margin without changing the DOM (research R4); if it fails, plan.md changes before anything is built on it. **Phase 2** lands the new tokens, fonts and theme mechanism together with the check scripts that read them, so CI never sees a half-migrated state. **US1** then makes every screen readable (faces, sizes, pastel roles, wrapping). **US2** is the biggest piece: the margin notes, the Files rail and the one-row AI toolbar. **US3 to US5** add the theme toggle, the shared navigation and the locked `design.md`. **Phase 8** runs the page gates and regenerates the visual baselines last, when the pixels have settled.

US3 creates the `AppNav` shell with the toggle in it; US4 completes it with the links, so US4 follows US3.

---

## Phase 1: Setup

- [X] T001 Spike the margin lift before building on it (research R4). Outside the repository (the session scratchpad), write one throwaway HTML page that copies the diff structure: a `position: relative` wrapper with a right padding, a `<table>` of code rows, and under one row a `<tr><td colspan>` holding a `position: absolute; top: auto; right: <negative margin>` note. Open it with Playwright at 1280px and assert (a) the note's top equals its row's top within 2px with no script, (b) the row collapses to one line height, (c) a note taller than the rows below does not move them. Then try `position: sticky` for a note inside a tall range wrapper (FR-025). Write the result into the "R4" section of specs/008-design-refresh/research.md as "Spike result 2026-12-xx: works / fallback needed", with the fallback (lift by measuring the row) if (a) or (b) fails. Nothing from the spike is committed except that text.
- [X] T002 [P] Add the font assets. Download `figtree-latin-wght-normal.woff2` and `jetbrains-mono-latin-wght-normal.woff2` from `https://cdn.jsdelivr.net/npm/@fontsource-variable/<family>@5.3.1/files/` into src/fonts/, and each package's `LICENSE` (OFL-1.1) as src/fonts/OFL-figtree.txt and src/fonts/OFL-jetbrains-mono.txt. Keep the Chivo Mono files for now (removed in T059). Do not add the npm packages (research R1).
- [X] T003 Record the baseline before any change: run `npm run typecheck`, `npm run test:unit` and `npm run test:e2e`, and write the failures that already exist (if any) as a short list at the end of specs/008-design-refresh/research.md under "Baseline before 008". A failure after this feature that is on that list is not caused by it.
- [X] T004 Try the 21st MCP before the custom pieces are built (constitution II: project components, then 21st, then custom). Call one 21st tool, for example a component search for a navigation bar and then for a theme toggle. If it answers, take the best match, read its real props through the MCP (constitution IX), adapt it to tokens and note it in plan.md's UI Plan as source 21st. If it asks for a sign-in the session cannot give, write one line under research R5 ("21st MCP unavailable on <date>: needs a browser sign-in; custom build, as in features 004, 006 and 007") and continue; the user can sign in later and ask for a re-check.

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: tokens, fonts, the theme mechanism and the scripts that check them, landing together.

**Tests first**

- [X] T005 [P] Extend tests/unit/contrast.test.ts with cases (add, do not edit existing ones) for the new `light-dark(a, b)` form: a token written as `light-dark` fills both maps; a `var(--other)` alias of such a token counts as declared for both themes; a bare literal colour in `:root` is reported missing for dark; a nested `oklch(...)` inside `light-dark(` splits at the top-level comma only; the old format still parses. They fail until T008.
- [X] T006 [P] Create tests/unit/theme-script.test.ts for src/lib/theme/script.ts: with a stored `"dark"` the script sets `dataset.theme = "dark"`; with `"light"` sets light; with nothing stored sets nothing; with `"blue"` sets nothing; with a `localStorage` whose `getItem` throws it sets nothing and does not throw. Run the exported script text with `new Function` against a fake `document` and `localStorage`. Fails until T009.
- [X] T007 [P] Extend tests/unit/check-tokens.test.ts: a `light-dark(oklch(...), oklch(...))` inside a fixture named like `src/styles/tokens.css` is not flagged; the same text in a component fixture is flagged.

**Implement**

- [X] T008 Update scripts/check-contrast.mjs (additive, per contracts/tokens.md "File format" 3): in `parseTokenBlocks`, when a `:root` value matches `light-dark(<a>, <b>)`, put `a` in `root` and `b` in `dark` (split at the top-level comma by counting parentheses); when a value is a bare `var(--x)` alias whose target is declared for both themes, declare the alias in both maps; keep the old `@media (prefers-color-scheme: dark)` parsing so the old fixtures still pass. Make T005 pass and keep every existing case in tests/unit/contrast.test.ts green.
- [X] T009 Create src/lib/theme/script.ts exporting `THEME_KEY = "gs-theme"` and `THEME_SCRIPT`, the source text of the inline script exactly as contracts/theme-persistence.md "The inline script" says (read the key in `try`, set `document.documentElement.dataset.theme` only for the strings `light` or `dark`, swallow errors). Make T006 pass.
- [X] T010 Rewrite src/styles/tokens.css from contracts/palette.md and contracts/tokens.md: one `:root` block, every colour as `light-dark(<light>, <dark>)` (including the seven `--pastel-*`, `--color-on-pastel`, `--color-ai-wash`, `--color-ai-edge`, `--color-avatar-1..5`, `--shade-1`, `--shade-2`), `color-scheme: light dark`, the two `:root[data-theme="light"|"dark"]` selectors that set `color-scheme`, the new type scale, weights (`--weight-strong: 500`), radii (12px, 8px), `--rule-bar: 1px`, `--shadow-soft` with `--shadow-card` as its alias, `--nav-h: 3rem`, `--rail-w`, `--note-w`, `--leader-w`, `--focus-w: 2px`, `--font-body`/`--font-display` reading `var(--font-face-body)` and `--font-mono` reading `var(--font-face-mono)` with the fallback stacks of research R1. Remove the `prefers-color-scheme` block; keep the reduced-motion block. Replace the Wayfind header comment with a short Sky comment pointing to design.md.
- [X] T011 [P] Rewrite src/styles/contrast-pairs.json to the pairs table in contracts/palette.md (text, chip fills, areas, control boundary at 3:1, focus, ai-edge, accent), keeping the `note` field on each entry. Keep pairs for roles that still exist; drop none that the new tokens still need.
- [X] T012 [P] Update src/app/globals.css: replace the Wayfind Hallmark stamp with a Sky stamp (`theme: custom`, genre modern-minimal, axes light/sans/neutral); rewrite `@custom-variant dark` to `(&:where([data-theme="dark"], [data-theme="dark"] *))` form so it cannot drift from the attribute; map the new tokens in `@theme inline` (`--shadow-soft`, `--nav-h`, `--rail-w`, `--note-w`, `--leader-w`, `--color-ai-wash`, `--color-ai-edge`, `--color-on-pastel`, `--color-avatar-1..5`, the pastels); point `--radius-xl` and up at `--radius-card`; move `font-variant-numeric: tabular-nums` off `body` onto a `.tabular` utility (counts, tables, line numbers); make the focus ring read `--focus-w` (2px) instead of `--rule-bar`, because `--rule-bar` becomes 1px and a 1px ring is too thin to see (the `:focus-visible` rule is `outline: var(--rule-bar) solid var(--color-focus)` today); keep the `[data-hairline]` mapping.
- [X] T013 Update src/app/layout.tsx: load Figtree and JetBrains Mono with `next/font/local` from src/fonts (variable weight `300 900` for Figtree, `100 800` for JetBrains Mono, `display: "swap"`, CSS variables `--font-face-body` and `--font-face-mono`, preload on), put both variables on `<html>`, add `suppressHydrationWarning` to `<html>`, and add `<head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>` as the first element in `<head>`. Do not add the navigation yet (US3 and US4). Remove the Chivo import.
- [X] T014 Run the foundation gates and fix what they find: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:tokens`, `npm run check:contrast` (must pass in both themes with the new pairs), `npm run check:hairline`, `npm run test:unit`, `npm run build`. Start `npm run stack:fixture` and look at `/`, `/pr/lumen-works/web-app/1207?tab=files` and `/setup/connections` in light and dark (emulate the system setting) to confirm nothing is unreadable or unstyled. Do not tune components here (US1).

**Checkpoint**: the app builds and passes the token and contrast checks with the new values; the theme follows the system setting.

---

## Phase 3: User Story 1 - Read everything comfortably (Priority: P1) 🎯 MVP

**Goal**: every screen uses Figtree and JetBrains Mono at the reading sizes, with pastel roles and black text on them, and code wraps.

**Independent Test**: tests/e2e/type-scale.spec.ts and the contrast check pass; open the inbox, a PR, drafts and each Setup section in both themes and read them (quickstart, story 1).

**Tests first**

- [X] T015 [P] [US1] Create tests/e2e/type-scale.spec.ts (uses `./helpers/hydrated`): for the inbox (`/`), a PR conversation and files tab (`/pr/lumen-works/web-app/1207`, `?tab=files`), `/drafts` and each of the five Setup sections, in both `colorScheme` values, read computed styles and assert: a PR title is 32px and a comment body is 18px, buttons and nav text 16px, a diff line 16px in `JetBrains Mono`, titles and buttons in `Figtree`, and file paths, branch names and commit ids in `JetBrains Mono` (find them by fixture text: a changed file path in the files list and in its card header, a branch name in an inbox row and in the PR header, a commit id in the timeline; these fail until T032); for each kind of text in contracts/tokens.md "Type contract" assert its size and family; walk every text-bearing element and assert none computes below 14px; assert every `font-weight` is 400 or 500. Fails until the sweeps below.
- [X] T016 [P] [US1] Create tests/e2e/code-wrap.spec.ts: on a PR fixture whose patch has a line longer than 160 characters (if none exists, add one with invented content to tests/support/build-pr-fixtures.ts and its fixture file under tests/fixtures/github/), assert the line wraps (its row is taller than one line height), keeps its indentation, shows no ellipsis (`text-overflow` is not `ellipsis`), and `document.documentElement.scrollWidth` does not exceed the viewport at the three widths.
- [X] T017 [P] [US1] Create tests/e2e/reflow.spec.ts for FR-004: at 320×568 and 640×400 (a 1280px window at 400% and 200% zoom) open the inbox, a PR in both tabs, `/drafts` and a Setup section and assert no horizontal page scroll and that every control is still visible and reachable by keyboard. Add a text-only enlargement case: set `document.documentElement.style.fontSize = "200%"` (the app sizes in rem) at 1280×800 and assert the same, since a browser's larger-text setting changes the root size without zooming the page.
- [X] T018 [P] [US1] Create tests/unit/avatar.test.ts for src/lib/pr/avatar.ts: `alex-rivera` gives initials `AR`, `tomas-berg` gives `TB`, a single word gives its first letter, `a_b.c` gives `AB`, a login with no letters gives `?`; the colour index is stable across calls, always 1 to 5, and the same login always gets the same one. Fails until T023.

**Implement**

- [X] T019 [P] [US1] Restyle src/components/ui/button.tsx and src/components/ui/badge.tsx through tokens: button `rounded-control`, `bw-hair` (1px), weight 500, heights `h-10` default and `h-8` small; `default` variant is the primary action (`bg-accent text-accent-ink`, hover slightly lighter by `color-mix` is not allowed in components, so hover uses `bg-ink-2`); `outline` and `secondary` are white with `border-ink-rule`, `shadow-soft`; `ghost` keeps no border; `destructive` is `bg-destructive-bg text-destructive` with an `ink-rule` border. Badge: `text-xs` (14px), `h-7`, `rounded-pill`, `border-transparent` on every role variant (forced-colours mode draws the border), `text-<role>` on `bg-<role>-bg`; keep the variant names. Keep the focus ring from globals.css.
- [X] T020 [P] [US1] Restyle src/components/ui/tabs.tsx to the pill tabs of the approved mockup: a `paper-2` pill track with `rounded-pill`, the selected tab on `paper-3` with `shadow-soft`, text-sm, weight 500; keep Radix roles and the `data-state` attributes the tests read.
- [X] T021 [P] [US1] Restyle src/components/ui/input.tsx, select.tsx, textarea.tsx and label.tsx: `rounded-control`, `bw-hair border-ink-rule` (control boundary at 3:1), `bg-paper-3`, text-sm (16px), `h-10` for single-line controls, placeholder in `text-muted`; label text-sm weight 500. Keep the native `<select>` and every prop.
- [X] T022 [P] [US1] Restyle src/components/ui/checkbox.tsx and switch.tsx (control boundary `border-ink-rule`, checked state `bg-accent` with an `accent-ink` mark, 24px hit target, visible focus) and src/components/ui/dialog.tsx and skeleton.tsx (dialog `rounded-card`, `bg-paper-3`, `shadow-pop`, overlay from tokens; skeleton `rounded-control`, `bg-paper-2`).
- [X] T023 [US1] Create src/lib/pr/avatar.ts (`avatarOf(login): { initials: string; index: 1|2|3|4|5 }` per data-model.md "Avatar") and src/components/ui/avatar.tsx (a 28px circle, `bg-avatar-<n>`, initials in `text-on-pastel`, `aria-hidden`, the login stays as text beside it). Use it wherever a login is shown as an author: src/components/sections/pr/ThreadComment.tsx, TimelineComment.tsx, TimelineReview.tsx, TimelineCommit.tsx, the entry in ThreadPanel.tsx, src/components/sections/inbox/PrRow.tsx. Make T018 pass.
- [X] T024 [P] [US1] Create src/components/sections/pr/LineCounts.tsx rendering `+n` and `−n` as two small pastel chips (`bg-diff-add-bg` and `bg-diff-remove-bg` are areas, so use the pastel primitives `bg-pastel-green` and `bg-pastel-pink`, mapped in T012, with `text-on-pastel`; do not borrow the CI role tokens for something that is not CI), keeping the sign. Replace every coloured-text count (`text-diff-add`, `text-diff-remove` on page text) in src/components/sections/pr/FilesView.tsx, FileSection.tsx and src/components/sections/inbox/PrRow.tsx with it, then search `src/` for any remaining `text-diff-add|text-diff-remove|text-destructive` used as plain text colour and fix each (contracts/tokens.md "No coloured text").
- [X] T025 [US1] Change the diff to wrap and use the new sizes in src/components/sections/pr/DiffTable.tsx and DiffRows.tsx: table text `font-mono text-sm` (16px), line height `1.75rem`, code cell `whitespace-pre-wrap [overflow-wrap:anywhere]` with no `truncate`, line-number cells `text-xs` `tabular`, the region keeps `role="region" tabindex="0"` and gets `overflow-x-auto lg:overflow-visible` (research R8). Keep the signs and their hidden words. Make T016 pass.
- [X] T026 [US1] Rewrite the one assertion that asserts a replaced rule: tests/e2e/pr-files.spec.ts around line 92 to 95 (`toHaveCSS("overflow-x", "auto")`). Replace it with: at 375 and 768 the region is focusable and the code wraps; at 1280 the code wraps and the page does not scroll sideways. Add one comment line naming spec FR-003 as the reason. Do not touch any other assertion in the file.
- [X] T027 [P] [US1] Prose at 18px: in src/components/sections/pr/Markdown.tsx, ThreadComment.tsx, TimelineComment.tsx, TimelineReview.tsx, SuggestionBlock.tsx, ConversationView.tsx, the PR description, and src/components/sections/review/DraftBox.tsx (comment text, severity, "Edited by you") use `text-base` (18px) for comment and explanation prose, `leading-normal`, `max-w-prose`-style measure, headings inside Markdown from the scale; code spans and blocks `font-mono text-sm`; links underlined in `text-ink` with `hover:` token colour. Meta lines (time, state, counts) `text-xs`.
- [X] T028 [P] [US1] Inbox sweep: src/components/sections/inbox/InboxScreen.tsx, PrRow.tsx, InboxToolbar.tsx, InboxHeader.tsx, StatusBadges.tsx, RefreshButton.tsx, InboxState.tsx, FetchNotice.tsx: sizes from the scale (`text-sm` interface, `text-xs` meta), pastel chips for CI, review and label states keeping icon plus word, rounded row surfaces on hover, hairline row dividers (`border-rule`), long titles, repositories and branches still truncate with the full value on hover and focus. Density is fixed by an existing test: tests/e2e/inbox.spec.ts line 184 requires at least 10 rows fully visible at 1280×800 and stays **unchanged**. With the 3rem bar (T051) a row may be at most 3.75rem tall: one title line at `text-sm` (16px) with tight leading, one meta line at `text-xs` (14px), vertical padding from the spacing scale, chips `h-7` on the same line. Run that test as soon as the rows are done; if it cannot pass without relaxing the rule, stop and ask the user before touching the test (spec Assumptions, research R13). Keep the density sentence in design.md accurate (T057).
- [X] T029 [P] [US1] PR header and conversation sweep: src/components/sections/pr/PrHeader.tsx (the title is `text-2xl`, weight 500), PrState.tsx, PrNotice.tsx, Timeline.tsx, TimelineItem.tsx, TimelineCommit.tsx, RefreshDetail.tsx, ThreadState.tsx, NewMarker.tsx, TimeStamp.tsx, LayoutToggle.tsx, DoneToggle.tsx, ViewedToggle.tsx: sizes, chips, hairlines, radius; no behaviour change.
- [X] T030 [P] [US1] Review components skin (sizes and chips only, no regrouping, that is T045): src/components/sections/review/Composer.tsx, FindingsList.tsx, SubmitDialog.tsx, SaveAsRuleDialog.tsx, ShortcutHelp.tsx, DeleteReasons.tsx, ReanchorForm.tsx, RunProgress.tsx, ClosedDrafts.tsx. Severity and state become pastel chips; dialogs use the restyled `dialog.tsx`.
- [X] T031 [P] [US1] Drafts and Setup sweep: src/app/drafts/page.tsx, src/app/setup/layout.tsx (the aside becomes a `bg-paper-2` rounded rail with a hairline border), src/components/sections/setup/SetupNav.tsx (current section marked with a `rounded-control` background and `aria-current`, not colour alone; pills are only for chips, tabs and badges, FR-008), and every panel under src/components/sections/setup/** (connections, schedule, repositories, rule sets, models): form rows, lists and status notes on the new scale and surfaces.
- [X] T032 [P] [US1] Put file paths, branch names and commit ids in the monospace face (FR-001). Today they are mono only because the body face is: just 17 files carry an explicit `font-mono`. Search `src/components/sections` and `src/app` for every place that shows a changed-file path, a branch (head or base), a commit id, or the repos-folder and clone path, and give each `font-mono`: at least src/components/sections/inbox/PrRow.tsx (branch head and base), src/components/sections/pr/PrHeader.tsx (head and base), FileList.tsx and FileSection.tsx (`filePathLabel`), ThreadBox.tsx and ThreadPanel.tsx (paths), TimelineCommit.tsx (commit id), src/components/sections/review/DraftBox.tsx, FindingsList.tsx and ClosedDrafts.tsx (paths), and under src/components/sections/setup/ the repositories folder path and clone paths. Repository names and PR numbers stay in the body face. Make the mono assertions of T015 pass.
- [X] T033 [US1] Confirm the Hairline figure is unchanged in behaviour: `npm run check:hairline`; open an inbox empty state (`/?state=empty-none`) in both themes and check the figure's strokes read in `--hairline-*` token colours and that there is still at most one figure.
- [X] T034 [US1] Run `npm run test:unit` and the whole `npm run test:e2e` (visual specs excluded; baselines come in Phase 8). For each failure decide: a regression (fix the code), or a test of a rule this spec replaces (rewrite the assertion to the new rule, never loosen it, and add the test name and the spec line to plan.md "Tests that assert a rule this spec replaces"). Make T015, T017 and T018 pass.

**Checkpoint**: US1 stands alone: both faces, the sizes, pastel roles with black text, wrapped code. This is the MVP.

---

## Phase 4: User Story 2 - Review with notes in the margin (Priority: P1)

**Goal**: on the Files tab, notes sit beside their lines, joined by thin lines, with ranges marked, a one-row AI toolbar, and the diff on the first screen.

**Independent Test**: tests/e2e/margin-notes.spec.ts passes at 375, 768, 1024, 1280 and 1360, and the existing review specs pass unchanged (quickstart, story 2).

**Tests first**

- [X] T035 [P] [US2] Create tests/unit/pr-notes.test.ts for the pure function in src/lib/pr/notes.ts: given a file's threads and draft comments it returns notes numbered 1..n in line order (GitHub and draft share the sequence, ties by creation time), each with `startLine`, `endLine`, `side`, `source`, and the label `Line 9` for one line and `Lines 9 to 10` for a range (no dash); returns for each code row the ids of the notes whose range contains it and which row is first and last; a thread with no line in the diff is returned as outdated and unnumbered. Fails until T037.
- [X] T036 [P] [US2] Create tests/e2e/margin-notes.spec.ts per contracts/margin-notes.md "Tests that prove this contract" (uses `./helpers/hydrated`, the fixture PR `/pr/lumen-works/web-app/1207?tab=files`, and the draft helpers of tests/e2e/pr-review-draft.spec.ts to create a one-line comment and a two-line comment with Shift+click on the `+` buttons, and an AI finding through the existing fixture run). At 1280×800 and 1440×900: the first changed line of the first file is within the viewport (SC-002); each note's top is within one row height of its first line, unless it was pushed down; no two notes' boxes overlap and none is hidden; the number on the code row equals the number in the note; "Line N" and "Lines N to M" appear; every row of a range has the bar and one bracket spans the range; hovering a note sets `data-linked` on its rows and hovering a row does the same for its note; focus does too. At 1000: no thin lines, notes under their hunk in line order. At 1280: **Files (14)** disclosure opens the list; at 1360: the rail is visible. Outdated thread shows in the margin labelled Outdated. In the split layout notes stay under their line. Also assert: at 1280 and 1440 the AI toolbar's Model, Rule sets, Instruction and run button share one row (same `y`) and below 1024 they wrap onto several rows (FR-015); the legend of the three source marks is in the summary row (FR-018); a file with no note has a full-width code card while a file with notes carries `data-has-notes` and reserves the margin (spec Edge Cases); on hovering a note, the computed border colour of the note and the stroke width of its thin line change, not only a data attribute (FR-019). Fails until the implementation below.

**Implement**

- [X] T037 [US2] Create src/lib/pr/notes.ts implementing T035 on top of the existing `placeThreads` (src/lib/pr/threads.ts) and `commentsAt` (src/components/sections/review/DraftProvider.tsx) without changing either; export `computeNotes(...)` and the label helper. Make T035 pass.
- [X] T038 [US2] Mark rows and notes in src/components/sections/pr/DiffRows.tsx, DiffTable.tsx, ThreadBox.tsx and src/components/sections/review/DraftBox.tsx: add the data hooks of contracts/margin-notes.md (`data-note`, `data-note-n`, `data-note-source`, `data-range-start`, `data-range-end`, `data-note-side` on notes; `data-range`, `data-range-first`, `data-range-last` on code rows), `data-has-notes` on the file section wrapper when the file has a note to lift, the left bar on range rows, the number marker in the first row (diamond, square or circle by source, `aria-hidden`), and the note header text "<Source word>, Line N" or "Lines N to M". Do not remove or move any existing attribute or element; do not change the split layout's placement.
- [X] T039 [US2] Create src/components/sections/pr/MarginLayout.tsx (client) with the **placement** half: per file section that has `data-has-notes`, at 1024px and wider and only in the unified layout, `ResizeObserver` plus `requestAnimationFrame` batching to (1) read each lifted note's height, (2) shift a note down by the minimum needed to clear the one above, (3) grow the wrapper to hold the last note. Skip closed `<details>` and files with no notes. Add the lift styles (wrapper `relative`, note content `absolute` with `top-auto`, offset by `--note-w` and `--leader-w`, the row collapsed to one line; the margin and the gap reserved only when `data-has-notes` is present) following the T001 spike result, in the classes of DiffRows.tsx and FileSection.tsx.
- [X] T040 [US2] Add the **drawing and linking** half to src/components/sections/pr/MarginLayout.tsx: (1) one `aria-hidden` SVG per file section with the thin lines and, for ranges, the bracket (contracts/margin-notes.md "Thin lines and bracket"), redrawn whenever the placement of T039 changes; (2) hover and keyboard-focus linking in both directions: `data-linked` on a note and its range rows, with the fixed cue of the contract (range rows take `--color-diff-highlight-bg`, the note's border becomes `--color-ink`, the thin line is drawn `--focus-w` wide), so the highlight never depends on colour alone (FR-019); (3) nothing is drawn below 1024px or in the split layout. Placement stays in T039; drawing and linking live here.
- [X] T041 [US2] Restyle the file as one card in src/components/sections/pr/FileSection.tsx: the `<details>` summary becomes the card header inside the code card (path in mono 16px, change word, counts via `LineCounts`, thread count, the Viewed checkbox kept as the sibling it is today), rounded `shadow-soft` card; the card is as wide as the code column and the margin sits beside it when the file has notes; a file without notes is full width (spec Edge Cases). Move the `OutdatedThreads` block so that at 1024px and wider in the unified layout it appears at the bottom of the margin (after the last note with a line) labelled Outdated with "Was line N" when known, and stays below the table elsewhere.
- [X] T042 [US2] **Deferred, recorded in spec FR-024:** make the comment form a margin note (FR-024, a SHOULD) in src/components/sections/review/Composer.tsx and the `composerUnder` rows of DiffRows.tsx: at 1024px and wider the open composer takes the same lifted position as a note for its line; below that it stays under the line. Keep every field, label and button.
- [X] T043 [US2] Frame and thread list in src/components/sections/pr/PrFrame.tsx and ThreadPanel.tsx (research R6): set `data-tab` on the frame root; on the **Conversation** tab keep the panel as the right column at 1024px and wider; on the **Files** tab the grid is one column and the panel shows only as the closed `<details>` strip "Threads and comments (n)" at every width (use `group-data-[tab=files]` variants on the two existing copies). Keep `findTarget`, `openAround`, the jump and the Escape return working; keep the sticky tab row.
- [X] T044 [US2] File rail and disclosure in src/components/sections/pr/FilesView.tsx and FileList.tsx: at 1360px and wider a two-column grid with a sticky rail (`--rail-w`, `bg-paper-2`, rounded, hairline) holding the file list with thread counts and the current file marked; below 1360px the same `FileList` inside a `<details>` whose summary is a **Files (n)** button, placed in the summary row; summary row with the totals chips, the "n of m viewed" count, the layout toggle and the legend of the three source marks.
- [X] T045 [US2] The one-row AI toolbar in src/components/sections/review/AiRunPanel.tsx (research R7): regroup, do not rewrite. At 1024px and wider one rounded `shadow-soft` bar: the diamond and "AI review", Model (same `Select` and label), Rule sets as inline checkbox chips (same inputs, same `htmlFor` labels, same order), Instruction as a one-line `Textarea` that grows on focus with the same `maxLength` and counter, then the run button; the earlier-findings radios, the file-limit `<details>` and the run status stay on a second line in the same bar when they appear today; below 1024px the bar wraps into rows. Do not move any visible control into a closed disclosure; keep every id, name and label string. Run tests/e2e/pr-review-run.spec.ts, pr-self-review.spec.ts and a11y.spec.ts to prove nothing changed.
- [X] T046 [US2] Only if T001 showed sticky works (FR-025, a SHOULD): make a note stay in view while any part of a tall range is on screen, in MarginLayout.tsx; add one test to tests/e2e/margin-notes.spec.ts (a range taller than the viewport, scroll through it, the note stays visible). If T001 showed it conflicts with the lift, do not build it: write one line under research R4 recording that FR-025 is deferred and why, and mark spec FR-025, User Story 2 scenario 10 and the "very long range" edge case "deferred" in spec.md so the three places agree.
- [X] T047 [US2] Regression pass on everything that touches the diff: `npx playwright test tests/e2e/pr-files.spec.ts tests/e2e/pr-hostile.spec.ts tests/e2e/pr-panel.spec.ts tests/e2e/pr-review-draft.spec.ts tests/e2e/pr-review-keyboard.spec.ts tests/e2e/keyboard.spec.ts tests/e2e/pr-states.spec.ts`. Fix regressions in the code. A failing assertion is a rewrite only if it asserts a replaced rule, and then it goes in plan.md's list.
- [X] T048 [US2] Measure the INP risk (research R11). Lighthouse CI has no INP, so INP is measured by tests/e2e/inp.spec.ts: run it unchanged (its `@stateful PR Files changed` case already exercises the files page) and it must pass. Then add tests/e2e/inp-notes.spec.ts modelled on it (same `web-vitals` script, `resetStack` before and after, tagged `@stateful`): seed a draft with at least 40 comments through the helper the existing review specs use (`fixtureAction` in tests/e2e/helpers/stack.ts, or by UI), open `/pr/lumen-works/web-app/1207?tab=files` at 1280px, then hover and focus notes, type in a comment, resolve a thread and resize the window, and assert INP under 200 ms. Record the number under research R11 as "Measured". If it is over 200 ms, reduce the work in MarginLayout.tsx (batch per section, skip sections off screen with an `IntersectionObserver`) until it passes.

**Checkpoint**: US2 passes on its own: notes in the margin, ranges, the one-row toolbar, the Files rail, and no regression in the review flow.

---

## Phase 5: User Story 3 - Choose light or dark in the app (Priority: P2)

**Goal**: a toggle on every page that remembers its choice, with no flash.

**Independent Test**: the new cases in tests/e2e/theme.spec.ts plus the three existing ones (quickstart, story 3).

**Tests first**

- [X] T049 [P] [US3] Append cases to tests/e2e/theme.spec.ts (add; do not edit the three existing tests): the toggle changes the computed body background and its label and `aria-pressed`, without navigation; the choice survives a reload, a second page in the same context, and a **new browser context created with the first one's `storageState`** (a new session, SC-005); a stored `dark` wins over an emulated light system and a stored `light` over dark; the first paint is already dark with `gs-theme=dark` stored (read the background at `DOMContentLoaded` as the existing no-flash test does); with `localStorage.getItem` and `setItem` overridden to throw (`page.addInitScript`) the page loads in the system theme and the toggle still switches it; a stored `"blue"` behaves as none. Fails until T050.

**Implement**

- [X] T050 [US3] Create src/components/sections/shell/ThemeToggle.tsx (client) per contracts/theme-persistence.md "The toggle": a ghost `Button` with a sun or moon from `lucide-react`, the visible text "Light" or "Dark" naming the active theme, `aria-pressed` for dark with a constant accessible name "Dark theme", `useSyncExternalStore` over the `data-theme` attribute and the `prefers-color-scheme` query, click sets the attribute to the opposite of the resolved theme and writes `THEME_KEY` inside `try`. No transition under reduced motion.
- [X] T051 [US3] Create src/components/sections/shell/AppNav.tsx (server component): a `<header>` with a `<nav aria-label="Main">` containing the product mark (three small shapes: diamond, square, circle, tokens only) with the name "GithubSanctum", and `ThemeToggle` at the right. The bar is **not sticky** (it scrolls away with the page, as in the mockup) and is `--nav-h` (3rem, a new token in tokens.css) high so the inbox keeps its 10 visible rows (T028). Mount it in src/app/layout.tsx above `{children}`. Links come in US4. Check that the single-`main` and single-`h1` expectations in tests/e2e/home.spec.ts still hold.
- [X] T052 [US3] Make T049 pass and run tests/e2e/theme.spec.ts (all cases), a11y.spec.ts and responsive.spec.ts; fix what the new header breaks. The header is not sticky, so the sticky tab row of PrFrame.tsx stays at the top of the viewport and needs no offset. Also run tests/e2e/keyboard.spec.ts and update the `STOPS` list at the top of its first test (lines 18 to 28): prepend the navigation's stops (the product link if it is a link, Inbox, Setup, the theme toggle) in reading order; its assertions (each stop focused, visible outline) are unchanged. The reason, "this feature adds controls before the main content", is already in plan.md's list of changed tests. Run tests/e2e/inbox.spec.ts as well: the 10-row test must still pass unchanged.

**Checkpoint**: US3 works on every page; nothing stored means the system theme, as before.

---

## Phase 6: User Story 4 - Find my way around the whole app (Priority: P2)

**Goal**: a shared navigation bar and one consistent look on every screen, state and dialog.

**Independent Test**: tests/e2e/nav.spec.ts and the walk in quickstart story 4.

**Tests first**

- [X] T053 [P] [US4] Create tests/e2e/nav.spec.ts: on `/`, a PR, `/drafts` and each of the five Setup sections the header shows the name and its three-shape mark, **Inbox**, **Setup** and the toggle; the link for the current page has `aria-current="page"` and an underline (computed `text-decoration-line`); at 375px the header's height is one row (its links and toggle share one `y`); the navigation has no Drafts item; on `/` with closed drafts present (use the fixture that the existing tests/e2e/drafts-closed.spec.ts uses) the inbox header still shows "Drafts of closed PRs (n)" linking to `/drafts`. Fails until T054.

**Implement**

- [X] T054 [US4] Create src/components/sections/shell/NavLinks.tsx (client, `usePathname`): **Inbox** (current on `/` and `/pr/**` and `/drafts`) and **Setup** (current on `/setup/**`), `aria-current="page"` plus a `rounded-control` background and an underline (not a pill, FR-008), `text-sm` weight 500, min target height 40px. Add it to AppNav.tsx between the mark and the toggle; at 375px the bar stays one row. Keep the existing "Back to inbox" links on pages; do not add Drafts to the bar. Make T053 pass.
- [ ] T055 [P] [US4] Surface consistency sweep for notices, states and dialogs that T028 to T031 did not cover: src/components/sections/inbox/FetchNotice.tsx, InboxState.tsx, src/components/sections/pr/PrNotice.tsx, PrBodySkeleton.tsx, src/components/sections/setup/StatusNote.tsx, ServiceDownHelp.tsx, ConnectionRow.tsx, ConnectionsPanel.tsx, CheckAgainButton.tsx, and the dialogs of `ui/dialog.tsx` users. Use one notice style (pastel fill by role with icon plus word, hairline, `rounded-card`) and one empty-state style.
- [ ] T056 [US4] Walk every screen and state of quickstart story 4 in light and dark at 375, 768 and 1280 (inbox default, loading, each empty reason, not connected, fetch failed; PR conversation and files; each notice from `?state=`; review dialogs; drafts; each Setup section including rule-set editor `src/app/setup/rule-sets/[id]/page.tsx`) with `npm run stack:fixture`, and fix each inconsistency in fonts, colours, hairlines, shadows, corners, chips or avatars at its component. List anything not fixed in specs/008-design-refresh/research.md under "Known gaps".

**Checkpoint**: US4 passes: the bar on every page and one visual language.

---

## Phase 7: User Story 5 - The design system stays one locked source of truth (Priority: P2)

**Goal**: `design.md` and the tokens describe the new system and are locked again.

**Independent Test**: the checks pass; design.md reads as the Sky system (quickstart, story 5).

- [X] T057 [US5] Rewrite design.md in the format of `.claude/skills/hallmark/references/design-md.md` (System, Tokens table, Roles with the chips-versus-areas rule, Type and density with the new sizes and the compact row height from T028 (the rule that at least 10 inbox rows fit on a 1280×800 screen stays, now counted with the 3rem bar), Controls, Motion, Hairline, Exports) for the Sky system; state that it replaces feature 002's rules that all text is monospace (its FR-007) and that the theme follows only the operating system (its FR-010); document the theme toggle, the storage key and the margin-note layout by pointing to contracts/theme-persistence.md and contracts/margin-notes.md; keep the sentence that tokens and `design.md` change only through a dedicated spec.
- [X] T058 [P] [US5] Add a one-line banner at the top of specs/002-design-foundation/contracts/tokens.md ("Amended by specs/008-design-refresh/contracts/tokens.md from feature 008") and update the header comment of src/styles/tokens.css to name feature 008 and `design.md`. Do not rewrite the 002 text.
- [X] T059 [US5] Remove the superseded face: delete src/fonts/chivo-mono-latin-wght-normal.woff2 and src/fonts/OFL.txt after `grep -rn "chivo\|Chivo" src design.md scripts tests` returns nothing but history notes; fix any reference. Rebuild.
- [ ] T060 [US5] Run `npm run check:tokens`, `npm run check:contrast`, `npm run check:hairline`, `npm run check:bundle` and `npm run test:unit`; all must pass. Confirm `src/styles/tokens.css` is still the only file with colour, font family, size and space values.

**Checkpoint**: US5 passes; the system is documented and locked.

---

## Phase 8: Page quality gates and polish

**Purpose**: the constitution's per-page gates (IV, VI, VIII), run when the pixels are final. For each page: the Hallmark sloplint gate (`npm run sloplint`, zero FAIL, every REFLEX fixed or waived with a written reason), the accessibility check (axe in `tests/e2e/a11y.spec.ts`, both themes, three widths), and visual regression.

- [X] T061 Cover the new screens with baselines. The visual specs already capture both themes (tests/e2e/visual.spec.ts: `SHOTS`, `SETUP_SHOTS`, `PR_SHOTS`; tests/e2e/visual-review.spec.ts; tests/e2e/visual-setup-states.spec.ts), so no dark spec is added. List the screens this feature introduces that have no baseline yet: the Files disclosure open at 1280, the one-row AI toolbar with its second line, a note on a range of lines, the navigation bar at 375. Add each as an entry in tests/e2e/helpers/views.ts (`PR_VIEWS` with `visual: true`) or as a case in tests/e2e/visual-review.spec.ts, following the pattern already there.
- [X] T062 Regenerate every visual baseline as an intended change with `npm run test:visual:update` (Podman must be running; this fills tests/e2e/visual.spec.ts-snapshots, visual-review.spec.ts-snapshots and visual-setup-states.spec.ts-snapshots, including T061's additions). Review the images by eye, page by page, against the approved mockup (direction A) before committing them.

**Inbox (`/` and its states)**

- [X] T063 Run `npm run sloplint` for the inbox pages and states; fix each FAIL; for each REFLEX fix it or record a waiver with its reason in the PR description (expected, intended: the pill radius on tabs and chips, the primary button sharing the ink token).
- [X] T064 Run the inbox part of tests/e2e/a11y.spec.ts in both themes at the three widths; fix every violation.
- [X] T065 Run `npm run test:visual` and confirm the inbox screenshots (the `SHOTS` list in tests/e2e/visual.spec.ts, from `VIEWS`) pass against the regenerated baselines in both themes.

**PR conversation**

- [X] T066 Run `npm run sloplint` for the PR conversation view; fix FAILs; fix or waive REFLEX with a reason.
- [X] T067 Run the PR conversation cases of a11y.spec.ts (both themes, three widths) and fix violations.
- [X] T068 Run `npm run test:visual` and confirm the PR conversation screenshots (the `PR_SHOTS` entries from `PR_VIEWS` that open the conversation tab) pass in both themes.

**PR files (margin notes)**

- [ ] T069 Run `npm run sloplint` for the PR files page with notes; fix FAILs; fix or waive REFLEX with a reason; run `/hallmark audit` on the PR files route and address its report or record why not.
- [X] T070 Run the PR files, review and thread-panel cases of a11y.spec.ts (both themes, three widths, plus 1024 and 1360 by `page.setViewportSize`) and fix violations, including focus visibility on a lifted note.
- [X] T071 Run `npm run test:visual` and confirm tests/e2e/visual-review.spec.ts and the `PR_SHOTS` entries for the files tab pass in both themes.

**Drafts of closed PRs**

- [X] T072 Run `npm run sloplint` for `/drafts`; fix FAILs; fix or waive REFLEX with a reason.
- [X] T073 Run the drafts cases of a11y.spec.ts (both themes, three widths) and fix violations.
- [X] T074 Run `npm run test:visual` and confirm the drafts screenshots pass in both themes (add a `/drafts` entry to `PR_VIEWS` or `VIEWS` in tests/e2e/helpers/views.ts if it has no baseline today).

**Setup (five sections)**

- [X] T075 Run `npm run sloplint` for the Setup pages; fix FAILs; fix or waive REFLEX with a reason.
- [X] T076 Run tests/e2e/setup-pages.spec.ts (axe, both themes, three widths) and fix violations.
- [X] T077 Run `npm run test:visual` and confirm tests/e2e/visual-setup-states.spec.ts and the `SETUP_SHOTS` entries pass in both themes.

**Cross-cutting**

- [X] T078 Run `npm run perf` (Lighthouse CI over the ten pages in lighthouserc.json) and confirm LCP under 2.5s, CLS under 0.1 and total blocking time under 200ms; INP is covered by tests/e2e/inp.spec.ts and T048 inside `npm run test:e2e`. If CLS regressed, check the font fallback metrics in src/app/layout.tsx first.
- [X] T079 Create tests/e2e/modes.spec.ts for FR-029 and the forced-colours edge case: with `page.emulateMedia({ forcedColors: "active" })` open the inbox and the PR files page and assert every chip (`[data-slot="badge"]`) and every margin note has a computed border width of at least 1px and an icon, a shape or a text word; with `reducedMotion: "reduce"` assert that the theme toggle, a button, a note and the range highlight have a computed `transition-duration` of `0s`, and that toggling the theme changes the page background at once. Fix the code for any failure.
- [ ] T080 Check by hand, once, on the PR files page and the inbox, what the automated cases (T079) cannot judge: keyboard only (tab through the bar, toggle, Files button, toolbar, a note's actions; focus never hidden behind a lifted note), and a look at forced colours and reduced motion for anything odd. Write the result as lines in this PR's description, not in the repository.
- [ ] T081 Run `npm run verify` and `npm run test:visual`; fix anything left. All gates must be green.
- [X] T082 Update specs/008-design-refresh/checklists/requirements.md "Notes" with what changed during implementation, and mark spec Status "Implemented". Add the three open decisions (Vietnamese letters, split layout, text on pastel) with the choice made.
- [ ] T083 User review (spec SC-009): open the finished screens next to the "before" images in `.hallmark/shots/` and ask the user to confirm the new screens are easier to read. If they want the Be Vietnam Pro fallback (research R1), the mockup look for text on pastel (R3), or the margin in the split layout (R4), record each as a follow-up spec change before closing.

---

## Dependencies and execution order

- **Phase 1** has no dependency; **T001 gates US2** (its result shapes T039 and T046) and can run beside T002, T003 and T004.
- **Phase 2** blocks all stories. Order inside it: T005 to T007 (tests, parallel) → T008 and T009 → T010 → T011 and T012 in parallel → T013 → T014.
- **US1 (Phase 3)** starts after Phase 2. Tests T015 to T018 are parallel. The primitives T019 to T022 are parallel. T023, T024, T025 follow the primitives; T026 follows T025; T027 to T031 and T032 are parallel after the primitives; T033 and T034 close the phase.
- **US2 (Phase 4)** needs US1 (it restyles the same files: DiffRows, DiffTable, FileSection, AiRunPanel) and T001. T035 and T036 parallel; then T037 → T038 → T039 → T040 → T041; T042 to T045 follow T040 and are independent of each other except that T043 and T044 both touch the Files tab layout (do T043 first); T046 after T040; T047 and T048 last.
- **US3 (Phase 5)** needs Phase 2 only and can run beside US1 and US2 on different files, except T051 edits src/app/layout.tsx (coordinate with T013).
- **US4 (Phase 6)** needs US3 (the `AppNav` shell) and the US1 sweeps; T055 needs T028 to T031.
- **US5 (Phase 7)** needs US1 to US4 to know the final values, so `design.md` is written last; T059 needs T013 (no remaining Chivo import).
- **Phase 8** needs every story. T061 and T062 come first; the per-page triples are independent of each other and can run in parallel after T062.

## Parallel examples

```text
After T014:   T015  T016  T017  T018                 (US1 tests, four different files)
              T019  T020  T021  T022                 (US1 primitives, different files)
After T040:   T042  T044  T045                       (Composer, FilesView/FileList, AiRunPanel)
Phase 8:      T063-T065   T066-T068   T072-T074   T075-T077   (per-page gates, after T062)
```

## Implementation strategy

1. **MVP**: Phase 1, Phase 2 and US1 (T001 to T034). The whole app reads comfortably in both system themes; stop and show it. This is the smallest slice that answers the reason for the feature.
2. **Increment 2**: US2. The review screen with margin notes; show it before continuing, since it is the largest change and the one most worth a second look.
3. **Increment 3**: US3 and US4 together (the toggle needs the bar), then US5, then Phase 8.
4. Commit after each group, never push without the user's go-ahead. Regenerate baselines once, in Phase 8 (T062), not after every change.

## Notes

- Defaults taken for the three open decisions (plan.md): no extra font for Vietnamese letters; notes stay under their line in the split layout; text on pastel is near-black. T083 asks the user to confirm or change them.
- The 21st MCP is tried by T004 before the custom pieces are built (T050, T054). If it still needs a sign-in the session cannot give, the exception is recorded as in features 004, 006 and 007, and the user can sign in later for a re-check.
- Tests that assert a replaced rule are rewritten, never loosened: T026 is the known case; T052 extends the Tab-order list of tests/e2e/keyboard.spec.ts because the bar adds controls (its assertions stay); T034 and T047 catch any other, and each goes in plan.md's list. tests/e2e/inbox.spec.ts (10 rows at 1280×800) is not replaced and is never edited (T028).
