# Data Model: Design Refresh

This feature has **no database change** and no server-side data. It defines one stored browser value and two derived view models. Nothing here is a table or a migration.

## Theme choice (stored, browser only)

| Field | Value |
|---|---|
| Where | `localStorage` of the browser profile that runs the app |
| Key | `gs-theme` |
| Allowed values | `"light"`, `"dark"`. The key being absent means "follow the system setting". |
| Written by | `ThemeToggle`, on every click |
| Read by | the inline script in `<head>`, before first paint; `ThemeToggle`, to show its state |
| Never | sent to the server, put in a cookie, written to the database or logged |

**Resolved theme** (derived, not stored): `data-theme` on `<html>` if it is `light` or `dark`; otherwise the system's `prefers-color-scheme`, updated live.

**Rules**

- Any other stored value is ignored, as if absent (the script validates against the two allowed strings).
- A read or write that throws is swallowed: the page still renders in the system theme and the toggle still works for the visit (spec FR-012).
- There is no third "system" state after a choice. Clearing the site's data returns to following the system (spec Assumptions).

**State transitions**

```text
absent --toggle--> light | dark       (the opposite of the resolved theme at that moment)
light  --toggle--> dark
dark   --toggle--> light
any    --storage cleared--> absent
```

## Margin note (derived at render time, never stored)

One comment thread, AI suggestion or comment of mine, shown beside a file's code. It is computed from data the pages already load (review threads from the server, the draft from the draft store); this feature adds no field to either.

| Attribute | Meaning | Source |
|---|---|---|
| `id` | the existing id of the thread or draft comment | thread id / draft comment id (unchanged) |
| `source` | `github`, `ai` or `mine`; decides the square, diamond or circle and its word | existing source of the thread or comment |
| `n` | its number in the file, 1 to N in line order; GitHub and draft notes share one sequence | computed per file |
| `startLine`, `endLine` | the first and last line it refers to; equal for one line | thread `startLine`/`line`; draft `startLine`/`line` |
| `side` | `LEFT` (old file) or `RIGHT` (new file) | existing `diffSide` / draft `side` |
| `state` | GitHub: Unresolved, Resolved, Outdated; AI and mine: active, with severity and rule for AI | existing |
| `placed` | whether its line is in this diff; if not it is shown in the file's margin as Outdated without a thin line | existing placement result (`placeThreads`) |

**Rules**

- A note is labelled "Line N" when `startLine === endLine`, otherwise "Lines N to M" (contracts/margin-notes.md).
- Every code row from `startLine` to `endLine` on the note's `side` belongs to the note's range; the first of them carries the number marker.
- Notes in one file are ordered by `startLine`, then by creation time; the margin keeps that order top to bottom.
- Numbering restarts in each file.

## Colour role map (design vocabulary, stored as tokens)

The role names are those of feature 002 and do not change; only their meaning in pixels does. Full list in contracts/tokens.md.

| Role family | Fill (the `-bg` token) | Mark and text | Non-colour marker (unchanged) |
|---|---|---|---|
| Source: GitHub | pastel grey | near-black ink | square and "GitHub" |
| Source: AI suggestion | pastel sky blue | near-black ink | diamond and "AI suggestion" |
| Source: mine | pastel lilac | near-black ink | circle and "Mine" |
| Diff added, CI passing, review approved | pastel green | near-black ink | `+` sign, check icon, word |
| Diff removed, CI failing, changes requested | pastel pink | near-black ink | `-` sign, cross icon, word |
| CI pending, thread unresolved, review pending | pastel butter yellow | near-black ink | clock icon, word |
| Draft, none, context | pastel grey | near-black ink | word |
| New, changed since my review | pastel sky blue / pastel peach | near-black ink | word |
| Destructive | pastel pink with a stronger edge | near-black ink | icon and verb |

Chips stay light pastel with near-black text in both themes. Areas (diff rows, the AI note's background) are pale in light and a deep tint of the same hue in dark, with the theme's normal ink on them; their values are in contracts/palette.md.

## Avatar (derived)

`login` to `{ initials, colourIndex }`: initials are the first letter of up to the first two segments of the login split on `-`, `_` or `.` (upper case); `colourIndex` is a stable hash of the login modulo 5, selecting `--color-avatar-1..5`. A login with no letters gives `?` and index 1. Nothing is stored or fetched.
