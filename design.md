# Design: GithubSanctum

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; the file is the rule. Tokens and this file change only through a dedicated spec (constitution III). Feature 008 (`specs/008-design-refresh`) is the spec that wrote this version: it replaces feature 002's rules that all text is monospace (002 FR-007) and that the theme follows only the operating system (002 FR-010).

## System

- Genre: modern-minimal
- Shape of the first page: app screen (a workbench: PR inbox, then the review screen)
- Theme: Sky (custom, Hallmark): a white page with near-black ink, neutral grey with no tint, every other colour a pastel carrying near-black text; soft shadows on hairlines, rounded corners
- Axes: light/grotesk-sans/neutral · posture: restrained
- Picked from three directions (Sky, Peach, Lilac) by the user on 2026-12-15; recorded in `specs/008-design-refresh/research.md`
- Themes: light and dark, both defined once in `tokens.css` as `light-dark(<light>, <dark>)`. With nothing stored the system setting decides, live. The toggle in the top bar forces one side and remembers it in `localStorage` under `gs-theme` (`contracts/theme-persistence.md`). An inline script applies the stored value before first paint.

## Tokens

`src/styles/tokens.css` is the source of truth (`:root` with `light-dark()` values and `color-scheme: light dark`; `:root[data-theme]` picks a side; a `prefers-reduced-motion: reduce` block). Components use Tailwind utilities or `var(--…)`; no raw colour, font, size or spacing value appears anywhere else (`npm run check:tokens`). Every foreground/background pair in `src/styles/contrast-pairs.json` passes WCAG 2.x AA in both themes (`npm run check:contrast`; values in `specs/008-design-refresh/contracts/palette.md`).

| Token                                                                   | Purpose                                                                                                                                                   |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--color-paper`, `-2`, `-3`                                             | Page ground; raised surface (rails, bands); the brightest surface (cards, inputs, popovers)                                                               |
| `--color-ink`, `--color-ink-2`                                          | Body and heading text; secondary text                                                                                                                     |
| `--color-muted`                                                         | Captions, meta text. Never below 4.5:1 on any paper level                                                                                                 |
| `--color-rule`, `--color-ink-rule`                                      | Decorative hairline (cards, rows, rails); the boundary of a control (3:1 on the page)                                                                     |
| `--color-accent`, `--color-accent-ink`                                  | The primary action: near-black fill in light, near-white in dark; text on it                                                                              |
| `--color-accent-2`, `--color-accent-2-ink`                              | Butter pastel for a highlighted figure or row, and its near-black text                                                                                    |
| `--color-focus`                                                         | `:focus-visible` outline, 3:1 on every paper level                                                                                                        |
| `--color-scrim`                                                         | The dimmed backdrop behind a dialog                                                                                                                       |
| `--pastel-*`, `--color-on-pastel`                                       | Green, pink, butter, sky, lilac, peach, grey; near-black text on every one, in both themes                                                                |
| `--color-ai-wash`, `--color-ai-edge`                                    | The area and the edge of an AI note                                                                                                                       |
| `--color-avatar-1` … `-5`                                               | Five pastels for avatars, picked by a stable hash of the login                                                                                            |
| `--font-body`, `--font-display`, `--font-mono`                          | Figtree for reading and interface (display is the same face); JetBrains Mono for code, paths and branches (OFL, self-hosted)                              |
| `--text-xs` … `--text-3xl`                                              | Type scale 0.875, 1, 1.125, 1.25, 1.5, 2, 2.5 rem: nothing below 14px, interface 16px, reading prose 18px                                                 |
| `--leading-tight`, `--leading-normal`                                   | 1.2 for headings, 1.6 for prose                                                                                                                           |
| `--weight-regular`, `--weight-medium`, `--weight-strong`                | 400 body, 500 labels, 500 headings and buttons (no weight above 500)                                                                                      |
| `--tracking-display`                                                    | -0.02em on headings only                                                                                                                                  |
| `--space-unit`, `--space-1` … `--space-12`                              | Spacing: 0.25rem unit (Tailwind `--spacing`); 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6 rem                                                       |
| `--container`                                                           | Maximum content width, 90rem                                                                                                                              |
| `--nav-h`, `--rail-w`, `--note-w`, `--leader-w`, `--line-code`, `--pin` | The top bar (3rem), the file rail (17rem), the margin of notes (26rem), the gap for thin lines (2.75rem), one code line (1.75rem), a note number (1.5rem) |
| `--radius-card`, `--radius-control`, `--radius-pill`                    | 12px surfaces, 8px controls, 999px chips and tabs                                                                                                         |
| `--rule-hair`, `--rule-bar`, `--focus-w`                                | 1px hairlines and borders; 2px for the focus ring and the linked thin line                                                                                |
| `--shadow-soft`, `--shadow-card`, `--shadow-pop`                        | A soft shadow under raised surfaces; a larger one only under what floats (tooltip, select list)                                                           |
| `--duration-fast`, `-base`, `-slow`                                     | 120, 220, 420 ms; all 0ms under reduced motion                                                                                                            |
| `--ease-standard`, `--ease-out`                                         | One eased curve for things that move                                                                                                                      |

### Roles

Each role has a mark colour `--color-<role>` and a fill `--color-<role>-bg`. **Chips versus areas** (spec FR-005): a small fill (a chip, badge, avatar, count) is a pastel in both themes and carries near-black text. A large area (a diff row, the AI note) is pale in light and a deep tint in dark and carries the theme's own ink. No role is conveyed by colour alone (feature 002 FR-004, FR-022): each pairs its colour with an icon shape and a text label, and keeps a visible border so it survives `forced-colors: active`.

| Group           | Roles                                                       | Non-colour marker                                                                                                                                                                                        |
| --------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source (FR-004) | `source-github`, `source-ai`, `source-mine`                 | A shape plus a word: GitHub is a square with the label "GitHub"; AI is a diamond with "AI suggestion"; mine is a circle with "Mine". Content from the AI never appears without the diamond and its label |
| Diff (FR-005)   | `diff-add`, `diff-remove`, `diff-context`, `diff-highlight` | A gutter sign: `+`, `-`, a blank gutter, and a 2px left bar on a commented line; added and removed lines also carry a hidden word                                                                        |
| CI (FR-006)     | `ci-passing`, `ci-failing`, `ci-pending`, `ci-none`         | Icon and text: check "Passing", cross "Failing", clock "Pending", dash "No checks"                                                                                                                       |
| Review (FR-006) | `review-approved`, `review-changes`, `review-pending`       | Icon and text: "Approved", "Changes requested", "Review pending"                                                                                                                                         |
| Label (FR-006)  | `label-draft`, `label-new`, `label-changed`                 | The text itself: "Draft", "New", "New changes since my review", set in a pill                                                                                                                            |
| Other           | `destructive`                                               | An icon and the verb, never colour alone; reserved for actions that delete or overwrite                                                                                                                  |

## Type and density

- Figtree for everything people read, JetBrains Mono for code, file paths, branch names and commit ids. Tabular numerals on counts (`.tabular`).
- Sizes: interface 16px (`--text-sm`); comments and AI prose 18px (`--text-base`); code 16px with long lines wrapping and keeping their indent; the smallest text, numbers and meta, 14px (`--text-xs`); the PR title 32px (`--text-2xl`). Weights 400 and 500 only.
- Headings at `--leading-tight`; a page has one `h1`. Prose uses `--leading-normal`.
- A PR row in the inbox is a compact `lg:h-14` with one line of title and one of meta, so at least 10 rows fit on a 1280×800 screen even with the 3rem top bar (`tests/e2e/inbox.spec.ts`, never edited). Long titles, repository names and branches truncate with an ellipsis; the full value stays in the DOM, and a tooltip shows it on hover and keyboard focus.
- Cards and rows divide with a `--color-rule` hairline; raised surfaces take `--shadow-soft`. No card inside a card.
- Sizes and gaps come from `--text-*` and `--space-*`, via Tailwind utilities. Nothing is sized in raw px or rem.

## Controls

- Primary: `--color-accent` fill (near-black in light, near-white in dark), text `--color-accent-ink`, 8px corners, 2.5rem high, weight 500
- Secondary and outline: `--color-paper-3` with a `--color-ink-rule` border and a soft shadow; ghost: transparent
- Tabs and choice sets: pills; the chosen one is raised (brightest surface, a hairline and a soft shadow); a pressed toggle button fills the primary colour
- Inputs: 8px corners, `--color-ink-rule` border on `--color-paper-3`; links are ink and underlined
- Chips and badges: pill shaped, pastel fill with `--color-on-pastel` text, icon plus word
- Navigation: a slim bar at the top (not sticky) with the product mark of three shapes, Inbox, Setup and the theme toggle; the current link has `aria-current="page"`, a fill and an underline
- Focus: a visible `--color-focus` outline, `--focus-w` wide, on every interactive element

## Review screen

- Margin notes: from 1024px, in the unified layout, comments and AI findings sit in a right margin level with their lines, joined by a thin line, with numbered markers and a bracket for a range. Layout, hooks and breakpoints: `specs/008-design-refresh/contracts/margin-notes.md`. Below 1024px and in the split layout the notes stay under their line.
- The file list is a sticky rail from 1360px and a "Files (n)" button below it; the thread list is a closed strip on the Files tab.
- The AI review controls are one toolbar row from 1024px.

## Motion

- Character: calm. Colour changes use the fast duration and the one curve. Under reduced motion every `--duration-*` is 0ms and everything ends at once; the margin layout and the highlight have no transition.

## Hairline

Figures appear only on hero, empty, onboarding and error screens, at most one per screen, through the single wrapper component (constitution V). They draw in `currentColor`, `--color-ink-2` and `--color-accent`.

## Exports

`src/styles/tokens.css` in this project. shadcn variables map to these tokens in `src/app/globals.css` (see `specs/008-design-refresh/contracts/tokens.md`, which amends `specs/002-design-foundation/contracts/tokens.md`). Tailwind, DTCG or other blocks are added here on request, per `export-formats.md`.
