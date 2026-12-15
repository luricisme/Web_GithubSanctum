# Contract: Design tokens (amendment to feature 002)

Amends `specs/002-design-foundation/contracts/tokens.md`. Where the two differ, this one wins from feature 008 on. The single source of truth stays `src/styles/tokens.css`; `design.md` documents it; `src/styles/contrast-pairs.json` proves it.

## File format

1. One `:root { ... }` block holds every token. Every **colour** is written once as `light-dark(<light>, <dark>)` with `oklch()` values. A non-colour token has one value.
2. `:root { color-scheme: light dark; }`. `:root[data-theme="light"]` sets `color-scheme: light`; `:root[data-theme="dark"]` sets `color-scheme: dark`. These two selectors are the only place `data-theme` appears in the token file.
3. **Parsing rule for `check:contrast`.** A colour is *declared for both themes* when it is `light-dark(a, b)` (write the same value twice if it does not change) or a `var(--other)` alias of a token that is. A bare literal colour in `:root` counts for light only and is reported missing for dark, as the old check reported a token left out of the dark block.
4. The `@media (prefers-reduced-motion: reduce)` block stays; the old `@media (prefers-color-scheme: dark)` block is removed.
5. No colour, font family, size or space value is written outside this file. `check:tokens` already excludes `tokens.css`, so it needs no change; a unit case proves `light-dark(` there is not flagged.

## Names kept (values change)

All of these keep their name and role:

`--color-paper`, `-2`, `-3` · `--color-ink`, `-2` · `--color-muted` · `--color-rule` · `--color-ink-rule` · `--color-accent`, `-ink` · `--color-accent-2`, `-ink` · `--color-focus` · `--color-source-{github,ai,mine}` and `-bg` · `--color-diff-{add,remove,context,highlight}` and `-bg` · `--color-ci-{passing,failing,pending,none}` and `-bg` · `--color-review-{approved,changes,pending}` and `-bg` · `--color-label-{draft,new,changed}` and `-bg` · `--color-destructive` and `-bg` · `--font-body`, `--font-display`, `--font-mono` · `--text-xs` to `--text-3xl` · `--leading-*` · `--weight-*` · `--tracking-display` · `--space-*` · `--container` · `--radius-*` · `--rule-hair`, `--rule-bar` · `--shadow-card`, `--shadow-pop` · `--duration-*` · `--ease-*`.

## What the names now mean

| Token | Before (Wayfind) | Now (Sky) |
|---|---|---|
| `--color-paper`, `-2`, `-3` | cool grey paper, blue tint | page white; rail and wells very light grey; brightest surface. Neutral: chroma 0.005 or less, no hue tint. Dark: near-black, three steps. |
| `--color-ink`, `-2`, `--color-muted` | blue-black ink | neutral near-black, softer near-black, mid grey. Muted never below 4.5:1 on any paper level. |
| `--color-rule` | row divider, 80% lightness | decorative hairline, very light (about 92% in light) |
| `--color-ink-rule` | divider inside ink fields | **boundary of every control**; at least 3:1 against the page in both themes |
| `--color-accent`, `--color-accent-ink` | cobalt and its text | **primary action fill** (near-black in light, near-white in dark) and the text on it; also link hover and the caret |
| `--color-accent-2`, `-ink` | amber fill and its text | pastel butter yellow highlight (text selection, highlighted figure) and near-black text on it |
| `--color-focus` | cobalt, 3:1 | near-black in light, near-white in dark; 3:1 on every paper level; the ring is 2px |
| role `-bg` tokens of **chips** (source, ci, review, label, destructive) | tints | **pastel fills**, light in both themes |
| role `-bg` tokens of **areas** (diff rows, highlighted line) | tints | pale pastel in light, **deep tint** of the same hue in dark |
| role mark tokens (no `-bg`) | coloured text | `--color-on-pastel` (near-black, both themes) for chips; `--color-ink` for areas; a role never uses coloured text |
| `--font-body`, `--font-display` | Chivo Mono | Figtree, then the sans fallback stack |
| `--font-mono` | Chivo Mono | JetBrains Mono, then the mono fallback stack |
| `--text-xs` | 0.8125rem (13px) | 0.875rem (14px), the smallest text anywhere |
| `--text-sm` | 0.875rem | 1rem (16px): interface text and code |
| `--text-base` | 1rem | 1.125rem (18px): comment, review and AI prose |
| `--text-lg`, `-xl` | 1.25, 1.5625 | 1.25, 1.5 |
| `--text-2xl` | 1.953rem | 2rem (32px): the PR title |
| `--text-3xl` | 2.441rem | 2.5rem |
| `--leading-tight`, `-normal` | 1.05, 1.55 | 1.2, 1.6 |
| `--weight-strong` | 800 | 500. Only 400 and 500 are used; `font-bold` and `font-semibold` map to this. |
| `--tracking-display` | -0.03em | -0.02em |
| `--radius-card`, `--radius-control` | 0 | 12px, 8px |
| `--rule-bar` | 2px | 1px. Surfaces and controls use one hairline. |
| `--shadow-card` | none | the soft shadow (below) |
| `--ease-standard` | `steps(1, end)` | `cubic-bezier(0.16, 1, 0.3, 1)` (one eased curve; reduced motion still zeroes the durations) |

## Names added

| Token | Purpose |
|---|---|
| `--shadow-soft` | the soft shadow under raised surfaces (cards, toolbar, selects, secondary buttons); `--shadow-card` is an alias of it |
| `--color-ai-edge` | the stronger sky line for the AI note's border and its thin line; used as a line, never as text |
| `--color-ai-wash` | the AI note's background area (pale sky in light, deep tint in dark) with `--color-ink` text |
| `--pastel-green`, `-pink`, `-butter`, `-sky`, `-lilac`, `-peach`, `-grey` | the seven pastel primitives that chip roles and avatars alias |
| `--color-on-pastel` | near-black text on any pastel chip, the same in both themes |
| `--shade-1`, `--shade-2` | theme-aware shadow colours, because `light-dark()` takes colours only |
| `--color-avatar-1` to `-5` | five pastel avatar fills; the initials on them are `--color-ink` variant for dark text |
| `--focus-w` | width of the `:focus-visible` ring (2px); `--rule-bar` is now 1px, so the ring needs its own token |
| `--nav-h` | height of the top navigation bar (3rem); the bar is not sticky |
| `--rail-w` | width of the file rail (17rem) |
| `--note-w` | width of the margin (26rem) |
| `--leader-w` | width of the gap holding the thin lines and the bracket (2.75rem) |

## Contrast contract (`contrast-pairs.json`)

Every pair is checked in both themes by `npm run check:contrast`. The starting values and the measured pairs are in [palette.md](palette.md).

- Text: `ink` and `ink-2` on `paper`, `paper-2`, `paper-3` at 4.5:1; `muted` on the same at 4.5:1.
- `on-pastel` on **every chip fill** (`source-*-bg`, `ci-*-bg`, `review-*-bg`, `label-*-bg`, `destructive-bg`, `accent-2`, `avatar-1..5`) at 4.5:1; `ink` and `muted` on every **area** (`diff-*-bg`, `ai-wash`) at 4.5:1.
- `accent-ink` on `accent` at 4.5:1.
- Non-text: `ink-rule` on `paper` and `paper-3` at 3:1 (control boundaries); `focus` on every paper level at 3:1; `ai-edge` on `paper` at 3:1 (it carries the AI note's thin line).
- **Pastel is never used as text on the page.** The checker has no pair with a pastel as foreground except where it is a line at 3:1.
- **No coloured text.** Counts such as +420 and −188 are shown as small pastel chips (green and pink) with near-black text, plus the sign, not as coloured text on the page. The mockups showed them as deep green and red text; this follows spec FR-005 instead.

## Type contract

| Kind of text | Family | Size | Weight |
|---|---|---|---|
| Page title (PR title) | body | `--text-2xl` (32px) | 500 |
| Section and card titles | body | `--text-xl` or `--text-lg` | 500 |
| Comment, review note, AI explanation, PR description | body | `--text-base` (18px) | 400 |
| Interface text, buttons, navigation, lists, form fields | body | `--text-sm` (16px) | 400 or 500 |
| Code, diff, file path, branch, commit id | mono | `--text-sm` (16px) | 400 |
| Chips, counts, line numbers, meta | body (or mono for line numbers) | `--text-xs` (14px) | 400 or 500 |

Nothing renders below `--text-xs`. The type-scale e2e test reads computed styles against this table.

## Tailwind mapping

`src/app/globals.css` maps each token to its Tailwind name in `@theme inline`, as today. Changes: `--font-weight-semibold` and `--font-weight-bold` keep pointing at `--weight-strong`; `--radius-sm` to `--radius-4xl` keep pointing at `--radius-control` except `--radius-xl` and above, which point at `--radius-card`; the shadcn variable block (`--primary` and the rest) keeps resolving to tokens, with `--primary` now the black or white action fill.
