# Design: GithubSanctum

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; the file is the rule. Tokens and this file change only through a dedicated spec (constitution III, spec FR-003).

## System

- Genre: modern-minimal
- Shape of the first page: app screen (a workbench: PR inbox)
- Theme: Wayfind (Hallmark), signage set as an interface: cool grey paper, blue-black ink, square 2px borders, cobalt for what is live
- Axes: light/mono/cool · posture: committed
- Picked from three directions (Console, Wayfind, Blueprint) by the user on 2026-12-10; recorded in `specs/002-design-foundation/research.md`
- Themes: light is Wayfind `platform`, dark is Wayfind `night`. Both follow the operating system setting; there is no in-app switch in this feature and no script.

## Tokens

`src/styles/tokens.css` is the source of truth (`:root` light values, a `prefers-color-scheme: dark` block, a `prefers-reduced-motion: reduce` block). Components use Tailwind utilities or `var(--…)`; no raw colour, font, size or spacing value appears anywhere else (`npm run check:tokens`). Every foreground/background pair in `src/styles/contrast-pairs.json` passes WCAG 2.x AA in both themes (`npm run check:contrast`).

| Token                                                    | Purpose                                                                                             |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `--color-paper`, `-2`, `-3`                              | Page ground; raised surface (bands, wells); the brightest surface (inputs, popovers)                |
| `--color-ink`, `--color-ink-2`                           | Body and heading text; secondary text. Ink is also the 2px border colour                            |
| `--color-muted`                                          | Captions, table heads, meta text. Never below 4.5:1 on any paper level                              |
| `--color-rule`, `--color-ink-rule`                       | Row dividers (hairline); control borders and dividers inside ink fields (3:1 on paper)              |
| `--color-accent`, `--color-accent-ink`                   | Cobalt: what is live and the primary action; text on it                                             |
| `--color-accent-2`, `--color-accent-2-ink`               | Amber fill for a highlighted figure or row, and the text on it. Never amber as text on paper        |
| `--color-focus`                                          | `:focus-visible` outline, 3:1 on every paper level                                                  |
| `--font-body`, `--font-display`, `--font-mono`           | One family, Chivo Mono (OFL, self-hosted), for everything                                           |
| `--text-xs` … `--text-3xl`                               | Type scale 0.8125, 0.875, 1, 1.25, 1.5625, 1.953, 2.441 rem                                         |
| `--leading-tight`, `--leading-normal`                    | 1.05 for headings, 1.55 for prose                                                                   |
| `--weight-regular`, `--weight-medium`, `--weight-strong` | 400 body, 500 labels, 800 headings and buttons                                                      |
| `--tracking-display`                                     | -0.03em on headings only                                                                            |
| `--space-unit`, `--space-1` … `--space-12`               | Spacing: 0.25rem unit (Tailwind `--spacing`); 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6 rem |
| `--container`                                            | Maximum content width, 90rem                                                                        |
| `--radius-card`, `--radius-control`                      | 0: square surfaces and controls                                                                     |
| `--radius-pill`                                          | 999px, the only rounded shape                                                                       |
| `--rule-hair`, `--rule-bar`                              | 1px dividers; 2px borders on surfaces, buttons and inputs                                           |
| `--shadow-card`, `--shadow-pop`                          | None on cards (depth is borders); a shadow only under a surface that floats (tooltip, select list)  |
| `--duration-fast`, `-base`, `-slow`                      | 120, 220, 420 ms; all 0ms under reduced motion                                                      |
| `--ease-standard`, `--ease-out`                          | `steps(1, end)` for board-stiff colour changes; one eased curve for things that move                |

### Roles

Each role has a mark colour `--color-<role>` and a tint `--color-<role>-bg`. A role is valid when mark-on-tint (4.5:1), mark-on-paper (3:1) pass in both themes. **No role is conveyed by colour alone** (FR-022, FR-004): each pairs its colour with an icon shape and a text label, and keeps a visible 1px border so it survives `forced-colors: active`.

| Group           | Roles                                                       | Non-colour marker                                                                                                                                                                                        |
| --------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source (FR-004) | `source-github`, `source-ai`, `source-mine`                 | A shape plus a word: GitHub is a square with the label "GitHub"; AI is a diamond with "AI suggestion"; mine is a circle with "Mine". Content from the AI never appears without the diamond and its label |
| Diff (FR-005)   | `diff-add`, `diff-remove`, `diff-context`, `diff-highlight` | A gutter sign: `+`, `-`, a blank gutter, and a 2px left bar on the highlighted (selected or commented) line                                                                                              |
| CI (FR-006)     | `ci-passing`, `ci-failing`, `ci-pending`, `ci-none`         | Icon and text: check "Passing", cross "Failing", clock "Pending", dash "No checks"                                                                                                                       |
| Review (FR-006) | `review-approved`, `review-changes`, `review-pending`       | Icon and text: "Approved", "Changes requested", "Review pending"                                                                                                                                         |
| Label (FR-006)  | `label-draft`, `label-new`, `label-changed`                 | The text itself: "Draft", "New", "New changes since my review", set in a bordered pill                                                                                                                   |
| Other           | `destructive`                                               | An icon and the verb, never colour alone; reserved for actions that delete or overwrite                                                                                                                  |

## Type and density

This is a dense, code-centric workbench; a person scans many rows.

- One face, Chivo Mono, tabular numerals on everything. Body 1rem (`--text-base`); list rows and metadata 0.875rem (`--text-sm`); labels, badges and table heads 0.8125rem (`--text-xs`) at weight 500, sentence case, no tracking, never small capitals.
- Headings 800 at `--leading-tight`; a page has one `h1`. Prose uses `--leading-normal`.
- A PR row is about 4 to 4.5rem tall including spacing, so at least 10 rows fit on a 1280×800 screen. Long titles, repository names and branches truncate with an ellipsis; the full value stays in the DOM, and a tooltip shows it on hover and keyboard focus.
- Rows divide with a `--rule-hair` line; surfaces carry a `--rule-bar` border. No card inside a card, no soft shadow.
- Sizes and gaps come from `--text-*` and `--space-*`, via Tailwind utilities. Nothing is sized in raw px or rem.

## Controls

- Primary: cobalt fill (`--color-accent`, text `--color-accent-ink`) · square · 2.5rem to 3rem high, weight 800
- Secondary: transparent, 2px ink border · same shape and height
- Choice sets and tabs: square cells sharing 2px borders; the chosen cell fills ink with paper text
- Inputs: square, 2px ink border on `--color-paper-3`; links are ink and underlined, cobalt on hover
- Focus: a visible `--color-focus` outline on every interactive element, appearing instantly

## Motion

- Character: still and stiff. One reveal at most; colour changes step; a live dot may blink once when a row updates and never loops. Under reduced motion every `--duration-*` is 0ms and everything ends at once.

## Hairline

Figures appear only on hero, empty, onboarding and error screens, at most one per screen, through the single wrapper component (constitution V). They draw in `currentColor`, `--color-ink-2` and `--color-accent`.

## Exports

`src/styles/tokens.css` in this project. shadcn variables map to these tokens in `src/app/globals.css` (see `specs/002-design-foundation/contracts/tokens.md`). Tailwind, DTCG or other blocks are added here on request, per `export-formats.md`.
