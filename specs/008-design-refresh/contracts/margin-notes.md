# Contract: Margin notes on the PR files screen

Covers spec FR-015 to FR-025 and User Story 2. Decisions: research R4, R6, R7, R8. Data: data-model.md, "Margin note".

> **Changed by feature 015 (FR-006).** There is no margin any more: every note sits under its line, at every width and in both layouts. Still valid: "DOM hooks" (except `data-has-notes`, which is gone), "Labels and numbers", the bar on the range rows, the highlight between note and rows (tint and note border), and "Accessibility". No longer valid: "Where it applies", the margin rows of "Breakpoints", the bracket and thin lines, "Layout rules", and the one-line toolbar (015 FR-003, FR-007, FR-008). An outdated thread is at the end of its file. The tests are in `tests/e2e/pr-notes.spec.ts`.

## Where it applies

- The **Files changed** tab, **unified** layout, at **1024px and wider**: notes sit in a margin to the right of the code.
- Below 1024px, and in the **split** layout at any width: notes stay in the row under their line, exactly as today.

## Breakpoints (exact)

| Width | What changes |
|---|---|
| 1360px and wider | file list is a sticky rail on the left (`--rail-w`) |
| below 1360px | the rail is a **Files (n)** disclosure (a native `<details>`) above the files |
| 1024px and wider | margin notes (unified layout); the AI toolbar is one row; the thread list on the Files tab is a closed disclosure strip |
| below 1024px | notes inline under their line; no thin lines or bracket; toolbar wraps to rows |

## DOM hooks (additive; no existing id, attribute or element is removed or moved)

On each **note** (the existing `ThreadBox` root, and the existing `DraftBox` root):

| Attribute | Value |
|---|---|
| `data-note` | the note's id (thread id or draft comment id) |
| `data-note-n` | its number in the file, 1 to N |
| `data-note-source` | `github`, `ai` or `mine` |
| `data-range-start`, `data-range-end` | first and last line (new-file line for `RIGHT`, old-file line for `LEFT`) |
| `data-note-side` | `RIGHT` or `LEFT` |

On each **code row** that lies inside some note's range:

| Attribute | Value |
|---|---|
| `data-range` | the id of the note whose range contains it; a space-separated list if ranges overlap |
| `data-range-first` | present on the row that starts the range (it carries the number marker) |
| `data-range-last` | present on the row that ends the range |

On each **file section** (the card): `data-has-notes` is present when the file has at least one note to lift. A file without it reserves no margin and its code card uses the full width.

Existing hooks stay exactly as they are: `data-thread-id`, `data-comment-id`, `data-panel-entry`, `data-file-path`, `data-current`, `data-add-comment`, the `role="region"` named "Changes in <path>", and every label and id in the review components.

## Labels and numbers

- One line: **"Line N"**. Several lines: **"Lines N to M"** (no dash; the project's copy rule forbids it).
- The number marker appears twice, with the same number: on the first row of the range (in the gutter at the code's right edge) and in the note's header.
- Marker shape follows the source: diamond (AI suggestion), square (GitHub thread), circle (mine), each next to its word in the note header, as in feature 002.
- Numbering is per file, in line order, shared by GitHub threads and draft comments.
- The summary row of the files screen shows a small legend of the three source marks with their words (GitHub, AI suggestion, Mine).

## Range marks

- Every row in a range has a bar on its left edge (2px, the note's source colour: `--color-ai-edge` for AI, `--color-ink-rule` otherwise).
- For a range of more than one row, a **bracket** is drawn on the code card's right edge from the top of the first row to the bottom of the last, and the thin line leaves the **middle** of the bracket. For one row the thin line leaves the row's middle.
- Hover or keyboard focus **inside a note** adds `data-linked` to its range rows and to the note. The cue is fixed: the range rows take `--color-diff-highlight-bg`, the note's border becomes `--color-ink`, and the thin line is drawn `--focus-w` wide instead of 1px. Hover or focus **on a row** with `data-range` does the same for its note. The tint is never the only cue: the note's border and the thin line also change, and the marker keeps its shape.

## Layout rules

1. The code card and the margin share one wrapper. The margin width is `--note-w`; the gap for the thin lines is `--leader-w`. Both are reserved only for a file with `data-has-notes`; any other file's code card is full width.
2. Before any script runs, a lifted note is level with its line when that line does not wrap: the lift box (`.note-lift`, inside the existing note cell) is absolutely positioned with a negative top margin of one line (`--line`), because its static position is the bottom of the code row (spike, research R4). `MarginLayout` then sets the box's `top` and `height` from the measured first and last range rows, which also corrects a line that wraps.
3. `MarginLayout` then walks the notes in line order; if a note would start above the bottom of the previous one plus the gap, it is shifted down by the difference. Notes are never hidden, never overlap, and a note that was shifted keeps its thin line to its own line.
4. It recomputes on resize, on font load, when a note's height changes (editing, replying, resolving) and when a file is opened. It does nothing for closed files or files with no notes.
5. The wrapper's height grows to hold the last note, so a tall note never overlaps the next file.
6. A range taller than the viewport keeps its note in view while any part of the range is on screen (spec FR-025): the lift box spans the whole range and the note inside it is `position: sticky` at a small top offset (verified in the spike).

## Thin lines and bracket

One `<svg aria-hidden="true">` per file section, drawn by `MarginLayout`, `pointer-events: none`. It carries no information that is not also in the numbers and labels, so it is decorative; under forced colours it uses `CanvasText`. Not drawn below 1024px.

## Notes whose line is not in the diff

A thread with no line in this diff (outdated, or its file was removed) is placed at the **bottom** of its file's margin, after the last note that has a line (at the top it would push every other note away from its line), with a header "Outdated" and, when the thread records it, its previous line ("Was line N"), without a thin line or bracket. Threads on files that are not in the diff at all stay in the existing "Threads on files not in this diff" group.

## Accessibility

- The DOM order stays line order, so reading and tab order follow the code; the notes are reachable with the keyboard and their actions keep their labels.
- Every action keeps a visible `:focus-visible` ring; a lifted note never covers the focused control (focus scrolls it into view).
- The number marker is `aria-hidden`; the note's header text ("AI suggestion, Lines 9 to 10") carries the same meaning as text.
- Reduced motion: no transition on the highlight, the thin line or the layout shift.
- 200% zoom and 320px width: the margin collapses under 1024px, so nothing scrolls sideways.

## The AI toolbar (spec FR-015)

At 1024px and wider the controls form one bar: title, Model, Rule sets (checkbox chips, same inputs), Instruction (one line that grows on focus, same limit and counter), Review with AI. The earlier-findings choice, the file limit and the run status follow on a second line when they apply today. Ids, names, label text and DOM order of every input are unchanged. Below 1024px the bar wraps into stacked rows.

## Tests that prove this contract

`tests/e2e/margin-notes.spec.ts` (new) at the three widths plus 1024 and 1360: level-with-line within one row height; zero overlaps between any two notes; marker numbers equal on code and note; "Line N" and "Lines N to M" text; range bar on every row and bracket spanning the range; hover and focus link in both directions; narrow fold; Files disclosure; outdated thread in the margin; first changed line visible without scrolling at 1280×800 and 1440×900.
