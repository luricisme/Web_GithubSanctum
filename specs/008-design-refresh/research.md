# Research: Design Refresh

Decisions for plan.md. Each has the choice, why, and what was rejected. No `NEEDS CLARIFICATION` remains; two choices are flagged for the user at the end (R1, R4).

## R1. Fonts: where they come from, which letters they cover

- **Decision**: Self-host the **Latin** variable woff2 of Figtree and JetBrains Mono (both OFL-1.1), copied into `src/fonts/` like the current Chivo Mono file, loaded with `next/font/local` as two CSS variables (`--font-face-body`, `--font-face-mono`) that `tokens.css` reads. Copy each licence beside its file. Delete the Chivo Mono file and its licence once nothing references them. Fallback stacks: `ui-sans-serif, "Segoe UI", system-ui, sans-serif` and `ui-monospace, "Cascadia Code", Consolas, monospace`.
- **Source of the files**: the `@fontsource-variable/figtree` and `@fontsource-variable/jetbrains-mono` packages, version 5.3.1, files `figtree-latin-wght-normal.woff2` and `jetbrains-mono-latin-wght-normal.woff2`, downloaded once and committed. The packages are not added as dependencies (this is how the current font is carried, and it adds nothing to the install).
- **Why**: the current face is Latin only and self-hosted; this keeps the same offline, no-request-at-run-time property (spec FR-001) and `next/font`'s metric-matched fallback, which keeps layout shift low (CLS budget).
- **Measured, not assumed**: drawing 67 Vietnamese letters with each file and comparing to the fallback alone (canvas diff in Chromium, 2026-12-15) showed **Figtree (latin + latin-ext) is missing 32 of 67**: ả ạ ẳ ặ ẩ ậ ẻ ẹ ể ệ ỉ ị ỏ ọ ổ ộ ơ ờ ớ ở ỡ ợ ủ ụ ư ừ ứ ử ữ ự ỷ ỵ. Figtree ships no Vietnamese subset. **JetBrains Mono's Vietnamese subset covers all 67.** Today's Chivo Mono (Latin only) has the same limitation, so nothing regresses.
- **Default**: no extra face, as spec FR-001 requires. Those letters render in the system font (Segoe UI on Windows, which covers them).
- **Option for the user**: add **Be Vietnam Pro** (OFL) as a per-letter fallback after Figtree, loaded lazily with `preload: false`, so the browser fetches it only when a missing letter appears. It needs a one-line exception in spec FR-001. A small follow-up, not a blocker.
- **Alternatives rejected**: `@fontsource-variable/*` as npm dependencies (more install weight, no gain); Google Fonts at run time (a network request, breaks local-first); latin-ext files through `next/font/local` (it cannot express `unicode-range`, so a second file would replace the first for every letter).

## R2. Theme: how light, dark, the toggle and the first paint fit together

- **Decision**:
  - `tokens.css` declares each colour **once** as `light-dark(<light>, <dark>)` under `:root`, with `color-scheme: light dark`.
  - `<html data-theme="light|dark">` forces one side by setting `color-scheme` to that value; with no attribute the system setting applies, live.
  - A **blocking inline script** in `<head>` (source in `src/lib/theme/script.ts`) reads the stored choice and sets the attribute before first paint. It is wrapped in try/catch so storage failures fall back to the system setting silently (spec FR-012).
  - The key is `gs-theme`; values `light` or `dark`. Absence means follow the system.
  - `ThemeToggle` is a client component using `useSyncExternalStore` over the attribute, so it has no state-in-effect and no hydration mismatch; the `<html>` tag carries `suppressHydrationWarning` because the script sets the attribute before React hydrates.
  - `globals.css`: the unused `@custom-variant dark` (no `dark:` utility exists in `src/`, verified by search) is rewritten to the attribute form so it cannot drift.
- **Why**: one declaration per token cannot drift between themes; `color-scheme` also themes native controls and scrollbars correctly for both the toggle and the system. `light-dark()` is supported by every current Chrome, Edge, Firefox and Safari.
- **Tooling impact (additive)**: `scripts/check-contrast.mjs` parses `:root` and the dark media block today. It gains: when a root value is `light-dark(a, b)`, `a` goes to the light map and `b` to the dark map (split at the top-level comma, since `oklch(...)` has none). Old-format fixtures still parse, so the existing unit tests pass unchanged; new tests cover the new form. `check-tokens.mjs` needs no change: it already excludes `src/styles/tokens.css`, so `light-dark(` there is not flagged. A unit case proves it. One more rule is added to the contrast check: a token counts as declared for both themes when it is `light-dark(a, b)` or a `var()` alias of one (contracts/tokens.md, File format 3).
- **Existing theme tests keep passing**: `theme.spec.ts` and the axe runs emulate the system colour scheme and store no choice, so they exercise the "follow the system" path, which is unchanged. New tests cover the stored choice and the no-flash first paint (quickstart story 3).
- **Alternatives rejected**: duplicating the dark block (about 70 declarations twice, drift needs its own guard); a cookie read in the root layout (every page becomes dynamic and the choice is sent to the server, against the spec's "kept in the browser"); `next-themes` (a new dependency for 20 lines).

## R3. Tokens: keep the names, change the values

- **Decision**:
  - **Keep every role token name** (`--color-source-*`, `diff-*`, `ci-*`, `review-*`, `label-*`, `destructive`, `paper*`, `ink*`, `muted`, `rule`, `accent`, `focus`) so `Button`, `Badge` and every component that uses a role class keep working. Change the values per the spec: neutrals with chroma about 0.005 and no hue tint; each role's `-bg` becomes a pastel fill; each role's mark colour becomes the near-black ink (or near-white in dark where the fill is also darkened), so text on a pastel is always near-black ink. A role's border becomes transparent-edged: forced-colours mode draws a visible border for it, and the icon, shape and word stay (spec FR-006).
  - **Two border strengths, on purpose.** Decorative hairlines (cards, rows, the file rail, the margin notes) use `--color-rule`, very light. The boundary of a **control** (input, select, textarea, checkbox, secondary button) uses `--color-ink-rule`, a mid grey that keeps **3:1 against the page**, because WCAG 2.2 1.4.11 and today's `design.md` require it. The mockups drew control borders in the light tone (about 1.3:1) and would have failed this; the real build must not copy that. The contrast pairs file gets a pair for it in both themes.
  - `--color-accent` stops meaning cobalt. It becomes the **primary action fill**: near-black in light, near-white in dark, with `--color-accent-ink` the opposite. `Button default`, links and focus already read it. The AI is carried by `--color-source-ai` (pastel sky blue).
  - **Type scale** (rem, 16px root): `--text-xs` 0.875 (14px, smallest anywhere), `--text-sm` 1 (16px interface and code), `--text-base` 1.125 (18px prose), `--text-lg` 1.25, `--text-xl` 1.5, `--text-2xl` 2 (32px PR title), `--text-3xl` 2.5. Diff code moves from `text-xs` to `text-sm`.
  - **Weights**: `--weight-regular` 400, `--weight-medium` 500, `--weight-strong` becomes 500. Tailwind's `font-semibold` and `font-bold` already map to `--weight-strong` in `globals.css`, so the 86 existing weight classes comply without edits.
  - **Shape**: `--radius-card` 12px, `--radius-control` 8px, `--radius-pill` stays. `--rule-bar` becomes 1px (hairline everywhere; the focus ring keeps its own 2px outline in `globals.css`). `--shadow-card` becomes a soft shadow; `--shadow-pop` stays for floating surfaces.
  - **New tokens**: `--shadow-soft`; `--nav-h`, `--rail-w`, `--note-w`, `--leader-w` (layout); five pastel `--color-avatar-1..5`; `--color-ai-edge` (the stronger sky line used for the AI note border and its thin line).
  - **Leading**: `--leading-normal` 1.6 for prose; `--leading-tight` 1.2 for titles; the diff line height is 1.75rem.
  - `body { font-variant-numeric: tabular-nums }` moves from the whole page to counts and tables only; Figtree's default figures read better in prose.
- **Gates move with it**: `contrast-pairs.json` is rewritten for the new values and adds black-on-each-pastel pairs and the pastel-as-line pairs at 3:1; `check:contrast` must pass both themes. `design.md` is rewritten from the Wayfind text to the Sky system and re-locked.
- **Alternatives rejected**: new role names (touches every component for no gain); generating the tokens with Hallmark's deal (the user already chose a direction from a reviewed mockup; Hallmark's gates still run on the result).

## R4. Margin notes: lifting notes out of the row flow without changing the DOM

- **Decision**:
  1. **DOM unchanged.** Threads (`ThreadBox`, server-rendered) and draft comments (`DraftBox`, client) stay in the rows under their line. Each note row gets data hooks (`data-note`, `data-note-n`, `data-range-start`, `data-range-end`), and every code row inside a note's range gets `data-range="<note id>"` (contracts/margin-notes.md).
  2. **CSS lifts the note at 1024px and wider, unified layout only.** The table wrapper becomes `position: relative` with room on its right; the note content inside its cell becomes `position: absolute` with the horizontal offset set and `top: auto`. An absolutely positioned box with `top: auto` keeps the vertical position it would have had in flow, which is **the row of its line**. So before any script runs, each note is already level with its line, and the row itself collapses to the height of the line.
  3. **`MarginLayout` (client hook, one per file section)** runs after layout and on resize and on font load. It reads each note's height and, going down the file, adds just enough offset to clear the note above, so notes never overlap and none is hidden. It draws the numbered markers' thin lines in one aria-hidden SVG and, for a range, the bracket. It listens through a `ResizeObserver` on the section, batches with `requestAnimationFrame`, and skips closed `<details>` and files with no notes.
  4. **Below 1024px nothing is lifted**: notes stay in their rows under the line, which is the current behaviour and also "folds under the hunk, in line order" (spec FR-022). Numbers stay; the SVG is not drawn.
  5. **Split layout keeps notes under their line** (the margin is for the unified layout). Two code columns plus a margin leave about 30 characters per column at 16px at 1440px wide. The layout toggle is unchanged. This narrows spec FR-017 and is recorded as an amendment in spec.md.
- **Numbering**: notes are numbered 1..n **per file**, in line order; a file with one note shows "1". Draft and GitHub notes share the sequence.
- **Why**: the existing jump feature (`PrFrame.findTarget` through `data-thread-id` and `data-comment-id`), the thread panel, keyboard focus order, the `Escape` return and every e2e locator keep working because no element is moved or duplicated. The riskiest assumption is the static-position behaviour of an absolutely positioned box inside a table cell; it is verified first in a short spike (tasks.md will make it the first implementation task) with the fallback of lifting the note by measuring the row instead.
- **Spike result 2026-12-15 (task T001, Chromium, a throwaway page outside the repository).** (a) *Static position is not the row's top*: the note row comes after its code row, so an absolutely positioned note with `top: auto` lands at the **bottom** of the line, one row too low. This part of the assumption was wrong. (b) The note row collapses to 0px and (c) a tall note pushes nothing below it: both hold. **Fix, verified in the same page:** a `margin-top` of one line (`--line`) puts the note exactly level with an unwrapped line with no script (0.0px); for a line that wraps onto several rows, `MarginLayout` measures the first range row and sets the lift box's `top` and `height` (0.0px after measuring). **Sticky works:** with the lift box sized to the whole range and the note `position: sticky` inside it, the note stays at the top offset while the range scrolls past and stops at the box's bottom (checked at 16px). So FR-025 is built, not deferred. The structure is therefore `<td><div class="note-lift"><div class="note">`: one wrapper added inside the existing note cell, no id, no element moved.
- **Long ranges** (spec FR-025): the note gets `position: sticky` within its range wrapper so it stays in view while any part of the range is on screen; if the spike shows this conflicts with the absolute lift, FR-025 (a SHOULD) is deferred and recorded, not forced.
- **Alternatives rejected**: render the notes a second time in a margin column (duplicate ids, `data-thread-id` matches twice, double focus stops); grid rows that span (the row grows with the note, pushing code apart); `position: sticky` only (cannot stack neighbours).

## R5. Top navigation and the theme toggle

- **Decision**: `AppNav` in the root layout above `{children}`: a `<header>` with a `<nav aria-label="Main">` holding the product mark and name, **Inbox**, **Setup**, and `ThemeToggle`. `NavLinks` is the only client part (`usePathname`) and sets `aria-current="page"` plus a visible underline, so the current page is not marked by colour alone. The bar is **not sticky** (it scrolls away, as in the mockup) and is `--nav-h` (3rem) high so the inbox keeps its 10 visible rows (R13). At 375px it is one row (two links and an icon button). The first implementation task tries the 21st MCP for a navigation bar and a theme toggle; if it still needs a sign-in, one line recorded here, as in features 004, 006 and 007, says so. Existing pages keep their own "Back to inbox" links and single `h1`/`main`.
- **Toggle**: a `ui/Button` (ghost) with a sun or moon icon and a visible label, `aria-pressed` for "dark", operable by keyboard. Icons come from `lucide-react`, already installed.
- **21st MCP, tried 2026-12-15 (task T004):** a tool search for the 21st server found no callable tool; the server needs a browser sign-in that this non-interactive session cannot give. Custom build, as in features 004, 006 and 007. The user can sign in later and ask for a re-check of the navigation bar and the theme toggle.
- **Why**: the root layout is the one place every page shares, and the spec requires the bar on every page.
- **Alternatives rejected**: a nav per page (nine places to keep in step); putting Drafts in the nav (spec decision: it stays in the inbox).

## R6. Files rail and the thread list

- **Decision**: the Files view gets a two-column grid at 1360px and wider: a sticky rail with the existing `FileList`, and the content. Below 1360px the rail is a native `<details>` whose summary is a **Files (n)** button, so it needs no script and works by keyboard. The thread list (`ThreadPanel`) keeps its place on the **Conversation** tab (right column at 1024px and wider, as today). On the **Files** tab it becomes a closed `<details>` strip above the files ("Threads and comments, n unresolved") so the diff and its margin get the full width; the existing "drawn twice" mechanism in `PrFrame` (beside the view, and as a details below 1024px) is reused, driven by the active tab.
- **Why**: the margin replaces the thread list as the way to see a thread next to its code; the list stays for jumping and filtering (spec FR-021).
- **Alternatives rejected**: removing the list (loses the Unresolved/All filter and the jump); a Dialog (focus trapping for something read in place).

## R7. The one-row AI toolbar

- **Decision**: regroup `AiRunPanel`, do not rewrite it. At 1024px and wider the controls sit in one rounded bar: the title with the diamond, Model, Rule sets as inline checkbox chips (the same inputs and labels), Instruction as a one-line textarea that grows on focus (same `maxLength` and counter), and the run button. The choice about earlier findings, the file limit `<details>` and the run status stay in the bar's second line, shown as today when they apply. Below 1024px the bar wraps into stacked rows. Every input keeps its id, name, label text and DOM order, and nothing that is visible today moves into a closed disclosure, so the e2e and a11y tests that drive it are unaffected.
- **Why**: the goal is to move the diff to the first screen (spec FR-016), not to change how a run is configured.
- **Alternatives rejected**: a popover for rule sets (hidden checkboxes break existing tests and take an extra click per run); a new settings flow (out of scope).

## R8. Code wraps; the scroll region

- **Decision**: diff code uses `white-space: pre-wrap` with `overflow-wrap: anywhere`. The region (`role="region" tabindex="0"`) keeps `overflow-x: auto` **below 1024px** (where it can still matter for a very long token) and uses `overflow: visible` from 1024px so the lifted notes are not clipped. The `tests/e2e/pr-files.spec.ts` assertion on `overflow-x: auto` is rewritten to assert wrapping and no page-level sideways scroll at the three widths.
- **Why**: spec FR-003 replaces feature 004's "code never wraps"; an overflow container would clip the margin.

## R9. Avatars

- **Decision**: a small `Avatar` span (initials of the GitHub login, first letters of up to two segments split on `-`, `_` or `.`), 28px, background one of `--color-avatar-1..5` chosen by a stable hash of the login, near-black initials. No image is fetched (local-first, no remote request). A login with no letters shows `?`.
- **Alternatives rejected**: GitHub avatar images (a request to a third party per author, and the privacy rule); shadcn's `Avatar` (built for images).

## R10. Tests and visual baselines

- **Unit**: theme script (stored, absent, throws, invalid value), `light-dark()` parsing in the contrast check and the raw-value check, note numbering and range marking, avatar initials and colour.
- **e2e** (new specs): `theme.spec` additions (toggle works, choice persists across reload and a new context, wins over the emulated system setting, no flash with a stored choice, falls back when storage throws); `nav.spec` (every page has the bar, current page marked, one row at 375, no Drafts item, Drafts link still in the inbox); `margin-notes.spec` (level with line within one line height, no overlaps, markers and numbers, range bar and bracket and "Lines 9 to 10", hover and focus both ways, narrow fold, Files disclosure, outdated thread in the margin); `type-scale.spec` (computed font family and size of each text kind, nothing under 14px, in both themes). The existing axe runs already cover both themes and the review states.
- **Visual**: all baselines are regenerated by `npm run test:visual:update` (needs Podman). The existing visual specs already capture both themes (`SHOTS`, `SETUP_SHOTS`, `PR_SHOTS` loop over light and dark), so no dark spec is added; only the screens this feature introduces and that have no baseline are added (tasks T061).
- **Why**: Constitution VIII (each story has acceptance tests) and the spec's "regenerating baselines is part of the feature".

## R11. Performance

- Two variable Latin woff2 files of about 20 KB each replace one; both `preload`ed with metric-matched fallbacks.
- `MarginLayout` does one read pass and one write pass per animation frame, only for open files that contain notes. A file with 50 notes costs 50 height reads, which should sit well under the INP budget. This is a prediction, not a measurement: a comment in `PrFrame.tsx` records that a large draft once pushed INP over 200 ms, so an INP test against a draft of 40 comments (tests/e2e/inp-notes.spec.ts, Lighthouse has no INP) is a named task, and the result decides whether the layout needs further batching.
- `box-shadow` is used only on a handful of raised surfaces, not on diff rows.

## R12. Process: Hallmark and `design.md`

- `design.md` is rewritten by hand in the format of `.claude/skills/hallmark/references/design-md.md` (genre, theme, tokens table, roles, type and density, controls, motion, hairline, exports) and re-locked with its own header text. The Hallmark stamp at the top of `globals.css` changes to a custom direction named Sky; `sloplint` reads it. Findings expected from the earlier mockup runs, to be handled in implementation: gate 41 (ink and button fill are the same token, intended), gate F7 (pill radius on tabs and chips, intended and recorded as waived with a reason), straight quotes in code samples (not prose).

## R13. Inbox density

- **Decision**: keep the rule that at least 10 inbox rows are fully visible at 1280×800 (feature 003 SC-003, asserted by `tests/e2e/inbox.spec.ts` line 184, not replaced, never edited). With a 3rem bar a row may be at most 3.75rem: one title line at 16px with tight leading, one meta line at 14px, padding from the spacing scale, chips on the same line. This was found by the analysis pass: larger text and the new bar would otherwise have broken that test silently.
- **If it cannot be met**: stop and ask the user before relaxing the rule; the choice is theirs (spec Assumptions).
- **Alternative rejected**: lowering the rule to about 8 rows and rewriting the test (more room per row, but it changes a decision made in feature 002 and needs a spec change first).

## Open items for the user

1. **Vietnamese letters (R1)**: default is no extra font; Be Vietnam Pro as a per-letter fallback is available if wanted.
2. **Split layout (R4)**: notes stay under their line there; say if the margin should also apply, in which case the split layout would need a minimum width.
3. **Text on pastel (R3)**: the spec says near-black text on every pastel fill, so +/− counts and status chips are black on pastel. The mockups used deep green and red text there. Say if the mockup look is preferred; it needs a one-line change to spec FR-005 and an extra "deep tint" token per role.

## Baseline before 008

Measured on 2026-12-15, before any change, with Node 22.24 (a portable copy: the machine has Node 24, which the project's `engine-strict` pins out) run from PowerShell (Git Bash makes Vitest fail to find its runner on every file). A failure after this feature that is on this list is not caused by it.

- `npm run typecheck`: passes.
- `npm run test:unit`: 769 of 770 pass. `tests/unit/repos-folder.test.ts` "scans at most 500 directories" times out at 5 s (this machine creates 500 directories slowly).
- `npm run test:e2e`, first half (everything except `@visual` and `@stateful`): 521 passed, 25 skipped, **3 failed**: `tests/e2e/pr-states.spec.ts:200` (a PR with 300 files, "under 5 seconds") at 375 and 768 wide, a timing limit; and `tests/e2e/a11y.spec.ts:59` ("dark theme, thread panel open") at 1280 wide, two `target-size` violations on `a[href$="#file-0"]` and `#file-1`. These are existing failures, not regressions.
- `npm run test:e2e`, second half (`@stateful`, 1280 wide, one worker): **158 passed**, 0 failed (5.0 minutes). Because `npm run test:e2e` joins the halves with `&&`, the first half's three failures stop it before this half; run the halves separately to see both.
- `npm run format:check` fails on 237 files here because the working tree is CRLF (`core.autocrlf = true`) and Prettier expects LF; CI on Linux is unaffected. Files changed by this feature are formatted with `prettier --write`.


**R11 result (2026-12-15, task T048).** `tests/e2e/inp-notes.spec.ts`, Chromium at 1280px, the seeded large draft (50 comments on one 460-line file, 51 after adding one): hover six notes, focus a button, type in an edit, save, add a comment, resize twice. **INP 120 ms** (limit 200). `MarginLayout` reads every measurement before it writes any style, so a pass costs one layout, not one per note; the first version (a read after each write) was never measured. `tests/e2e/inp.spec.ts` passes unchanged.

**R11 follow-up (2027-01-02).** The CI runner measured 208 to 216 ms. Little of it was script: each click made the browser lay out and paint the diffs of all 300 files. In a PR of more than 50 files, from 1024px, `DiffTable` now has `content-visibility: auto`, so diffs out of sight are skipped. A diff with notes is not, and neither is any diff on a narrower screen, because its height cannot be estimated from its rows and the scrollbar would jump. With the CPU slowed twice (12 runs each), opening a file went from 160 to 104 ms and confirming a delete from 160 to 112 ms (medians); the slowest click went from 232 to 152 ms.
