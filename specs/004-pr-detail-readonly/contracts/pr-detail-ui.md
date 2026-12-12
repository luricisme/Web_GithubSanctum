# Contract: PR detail UI

What the screens show and how they behave. Data and actions are in
[pr-detail-data-and-states.md](./pr-detail-data-and-states.md). All styling uses existing tokens
(spec FR-026, SC-010); no token or `design.md` change.

## Page frame

```text
┌ PrHeader: title · #n · owner/repo · base ← head · [Draft] · CI · review · Open on GitHub ┐
│ Loaded <time> · Refresh                         (only when data came from GitHub/stored) │
├ Tabs: Conversation | Files changed (n) ─────────────────────────────────────────────────┤
│ view (one visible, both mounted)                          │ ThreadPanel (≥ 1024 px, right)│
└──────────────────────────────────────────────────────────┴───────────────────────────────┘
below 1024 px: ThreadPanel is a closed `<details>` "Threads and comments (n)" above the view
```

- **Header** (server, from the stored row for the first paint, then confirmed by the live load):
  title (full text in the DOM, wrapped, never cut), number, repository, `head` into `base`, a
  **Draft** label, CI and review badges (existing `CiBadge`, `ReviewBadge`), a link
  "Open on GitHub" (new tab, `rel="noopener noreferrer"`), and a link back to the inbox that
  restores its tab, filters and sort (the inbox keeps them in its address; the link is `/` plus the
  `back` value of the PR address, see the data contract, FR-001).
- **Loaded line**: "Loaded 14:32" with the exact date on hover/focus and for screen readers, and
  **Refresh** (`Button`, shows "Refreshing…", disabled while running, `aria-live="polite"` status).
  Refresh calls `router.refresh()` inside `useTransition`; it never opens a second request while
  one is running.
- **Tabs**: the existing Radix `tabs` component. Both panels stay mounted (`forceMount`, inactive
  one `hidden`). The tab is mirrored into `?tab=` with `history.replaceState`. Each panel's scroll
  offset is saved when leaving and restored when returning (FR-003).
- **Skeleton**: while the body streams, a `Skeleton` block reserves the height of a typical
  Conversation (no layout shift, CLS < 0.1).

## Conversation view

- Description (Markdown, or "No description"), then the timeline in time order. Entries are
  separated by the hairline rule; each has an author, an exact time on hover/focus, and the **New**
  marker when `isNew`.
- **Comment**: author, time, body, "Open on GitHub" link when the URL is safe, **Done** toggle.
- **Review**: author, verdict word with an icon (Approved, Changes requested, Commented,
  Dismissed), the summary text when present, "N line comments" (links to the first of them in
  Files changed), **Done** toggle (only when it has summary text).
- **Commit**: short headline, author, time, short oid (7 characters, link to GitHub).
- Source distinction (principle 2): content from GitHub carries the `--color-source-github*` role
  as a left rule; local marks (Done, Viewed) use `--color-source-mine*` and always say "(local)"
  in their accessible name so it is clear they never reach GitHub.
- A body cut at the limit shows "Showing the first part. Open on GitHub for the rest."
- A suggestion block shows "Suggested change" with removed/added lines; there is no apply control.

## Files changed view

- **Summary line**: "N files · +A −D · V viewed" (V from the Viewed marks).
- **File list**: every file as a link to its section, with change type word, `+a −d`, and a
  thread count when it has threads. A partial list says "Showing the first 3,000 files. Open on
  GitHub for the rest."
- **Per file**: a `<details>` section. `<summary>` holds the path (renamed: "old → new"), counts,
  the **Viewed** checkbox (shadcn `checkbox`, label "Viewed (local)"), and the thread count.
  Opening state follows research R5 (closed above 400 changed lines or after 1,500 rendered lines).
  Marking a file viewed closes it; unmarking leaves it as is.
- **Layout toggle**: "Unified | Split" (two buttons with `aria-pressed`), persisted by
  `setDiffLayout`; at widths below 768 px split falls back to unified with a one-line note, since
  two columns do not fit.
- **Diff table**: a real `<table>` with old and new line-number columns, a sign column, and code
  with `white-space: pre`; the code area scrolls horizontally **inside** its own container, never
  the page (spec edge case, FR-026). Added/removed/context rows use `--color-diff-*` plus the sign
  character, so meaning never relies on color. Long lines are not truncated.
- **Thread box** (under its line): `ThreadBox` with the state labels **Unresolved**, **Resolved**,
  **Outdated** (words with an icon), each comment (author, time, body, **New** marker), "resolved
  by <login>" when known, and "N more comments on GitHub" when truncated. Resolved threads render
  collapsed (one summary line, expandable); outdated threads show their `diffHunk` as context
  above the comments. A thread range's box sits under its last line.
- **Not-diffable files**: the file body is one sentence: "Renamed, no content changes",
  "Binary or empty file: no text changes to show", "Diff too large to show: open on GitHub", or
  "Diff not stored: open on GitHub" (stored copy without patches).
- **Threads on files not in this diff**: a final section listing those threads with the same box.

## Thread panel

- Header "Threads and comments" with a count, and a two-option group **Unresolved | All** (the
  default is the list rule in the data model). A PR not in my lists defaults to All.
- Entries are a list of buttons: `where`, author, a one-line excerpt, reply count, a state word
  (Unresolved, Resolved, Outdated, Done) and **New** when `isNew`. Threads come first in file and
  line order, then general comments in time order, under a "General" subheading.
- Selecting an entry runs **jump**: switch to its tab if needed, open its file's `<details>`,
  scroll it into view (`scroll-margin` below the sticky header), move focus to the target, mark it
  as current (`aria-current="true"` on the entry, a visible ring on the target). Escape returns
  focus to the entry.
- The counts shown (unresolved threads) are the same numbers as the inbox row (FR-017); general
  comments are counted under their own label "General comments (n)".

## Marks

- **Viewed** and **Done** are optimistic toggles: they change at once, call the action in a
  transition, and revert with a short `role="status"` message if the action returns `ok: false`.
  Their accessible names include "(local)".
- On a PR that is not stored, both are replaced by one line near the summary: "This pull request is
  not in your inbox, so marks are not saved." The panel filter still works (nothing is done).

## States (all use the existing state components and the shared copy)

| Result | Shown |
|--------|-------|
| `ready` | The frame above. |
| `ready_stored` | The frame plus a notice above the tabs: the failure sentence, "Showing what was loaded at <time>; it may be out of date.", and **Try again** (`Refresh`); a rate limit shows when it can be retried and disables Try again until then. |
| `not_tracked` | Header-less message with the `not_tracked` copy, "Open on GitHub" and "Back to inbox". |
| `error` | The code's sentence and next step, with "Back to inbox" and, for network, rate limit and unavailable, **Try again**. |
| `invalid_address` | "This address is not a pull request." and "Back to inbox". |
| `partial` | The existing partial notice wording above the tabs. |

No state shows a Hairline figure (constitution V: this feature adds none). Error text never
contains a URL, token, stack or raw GitHub message.

## Text from GitHub

- Rendered only by the Markdown component (R6) or as plain text by React; never
  `dangerouslySetInnerHTML`. Titles, branch names, paths, logins and excerpts are plain text.
- Look-alike and control characters: control characters are stripped on mapping; right-to-left and
  zero-width characters in a **path or login** are rendered visibly as `\u{…}` escapes by a small
  formatter so a path cannot disguise itself.
- Links from text: only `http`, `https`, `mailto`; new tab; `noopener noreferrer nofollow`.
- Images: never loaded; shown as the link "Image: <alt text>".

## Inbox row

- `PrRow` gets `NewBadge` after the title: the word **new** plus the kinds and counts in words,
  e.g. "new: 2 comments, 1 commit" (`aria-label` repeats it as a sentence); hidden when all are
  zero. It uses `--color-label-new*` (already in the design) and is text, never color alone.
  Counts of 100 show "100+".
- "Open in app" is a link (`Button asChild` over `<a href>` to the PR address, `prefetch={false}`
  via `next/link`), with the same accessible name as today.

## Accessibility and keyboard

- WCAG 2.2 AA in both themes; every control reachable by Tab in reading order: header, tabs,
  panel (or its `<details>`), view content; no keyboard trap; visible `:focus-visible` everywhere.
- `<summary>` of each file is the disclosure control; the Viewed checkbox inside it does not toggle
  the disclosure (its click stops propagation, and it is also reachable by keyboard).
- Tabs: arrow keys move between tabs, Enter/Space activate (Radix behaviour, existing).
- Status changes (Refresh, marks failing, stored copy) are in `role="status"` regions.
- `prefers-reduced-motion`: no scroll animation on jump (instant), no transitions on toggles.
- Responsive: 375, 768, 1280 px, no horizontal page scroll; only code areas scroll.

## Components

See the UI Plan in [plan.md](../plan.md).
