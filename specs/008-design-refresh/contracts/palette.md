# Contract: Sky palette, the starting values

The exact values for `src/styles/tokens.css`, taken from the mockup the user approved (direction A) and **measured**: all 74 text and line pairs below pass in both themes (WCAG 2.x, the same maths as `scripts/check-contrast.mjs`; run on 2026-12-15). Names and meaning: [tokens.md](tokens.md). A value may be nudged during implementation only if `npm run check:contrast` still passes and the change is noted in `design.md`.

All colours are OKLCH, written `light-dark(<light>, <dark>)`. `N(L)` below means `oklch(L% 0.005 260)`, the neutral with no hue tint.

## Two kinds of fill

- **Chips, badges, markers, avatars, small buttons**: a pastel fill with `--color-on-pastel` (near-black, the same in both themes) as text. Pastels are light in both themes.
- **Areas** (diff rows, the AI note's background): pale pastel in light, a **deep tint** of the same hue in dark, with the theme's normal `--color-ink` as text. A large bright area in the dark theme would glare.

## Pastel primitives and the ink on them

| Token | Light | Dark |
|---|---|---|
| `--pastel-green` | `oklch(92.5% 0.06 155)` | `oklch(86% 0.08 155)` |
| `--pastel-pink` | `oklch(93% 0.045 10)` | `oklch(86% 0.07 10)` |
| `--pastel-butter` | `oklch(94% 0.07 95)` | `oklch(88% 0.08 95)` |
| `--pastel-sky` | `oklch(92% 0.05 225)` | `oklch(86% 0.06 225)` |
| `--pastel-lilac` | `oklch(92% 0.05 300)` | `oklch(86% 0.07 300)` |
| `--pastel-peach` | `oklch(93% 0.05 50)` | `oklch(86% 0.07 50)` |
| `--pastel-grey` | `N(94)` | `N(82)` |
| `--color-on-pastel` | `N(17)` | `N(17)` (written twice; see the parsing rule in tokens.md) |

## Neutrals and actions

| Token | Light | Dark |
|---|---|---|
| `--color-paper` | `N(99.6)` | `N(14)` |
| `--color-paper-2` | `N(97.2)` | `N(18.5)` |
| `--color-paper-3` | `N(99.8)` | `N(11.5)` |
| `--color-ink` | `N(17)` | `N(96)` |
| `--color-ink-2` | `N(32)` | `N(85)` |
| `--color-muted` | `N(47)` | `N(70)` |
| `--color-rule` (decorative hairline) | `N(92.5)` | `N(27)` |
| `--color-ink-rule` (control boundary, 3:1) | `N(62)` | `N(52)` |
| `--color-focus` | `N(17)` | `N(96)` |
| `--color-accent` (primary fill) | `N(17)` | `N(96)` |
| `--color-accent-ink` | `N(99.6)` | `N(14)` |
| `--color-accent-2` | `var(--pastel-butter)` | same alias |
| `--color-accent-2-ink` | `var(--color-on-pastel)` | same alias |

## Roles

Marks (the text and icon colour of a role) and fills (`-bg`):

| Role | Mark | Fill (`-bg`) |
|---|---|---|
| `source-github` | `var(--color-on-pastel)` | `var(--pastel-grey)` |
| `source-ai` | `var(--color-on-pastel)` | `var(--pastel-sky)` |
| `source-mine` | `var(--color-on-pastel)` | `var(--pastel-lilac)` |
| `ci-passing` | `var(--color-on-pastel)` | `var(--pastel-green)` |
| `ci-failing` | `var(--color-on-pastel)` | `var(--pastel-pink)` |
| `ci-pending` | `var(--color-on-pastel)` | `var(--pastel-butter)` |
| `ci-none` | `var(--color-on-pastel)` | `var(--pastel-grey)` |
| `review-approved` | `var(--color-on-pastel)` | `var(--pastel-green)` |
| `review-changes` | `var(--color-on-pastel)` | `var(--pastel-peach)` |
| `review-pending` | `var(--color-on-pastel)` | `var(--pastel-butter)` |
| `label-draft` | `var(--color-on-pastel)` | `var(--pastel-grey)` |
| `label-new` | `var(--color-on-pastel)` | `var(--pastel-lilac)` |
| `label-changed` | `var(--color-on-pastel)` | `var(--pastel-peach)` |
| `destructive` | `var(--color-on-pastel)` | `var(--pastel-pink)` |
| `diff-add` (area) | `var(--color-ink)` | light `oklch(95.5% 0.045 155)`, dark `oklch(26% 0.035 155)` |
| `diff-remove` (area) | `var(--color-ink)` | light `oklch(95.5% 0.03 10)`, dark `oklch(26% 0.035 10)` |
| `diff-context` (area) | `var(--color-muted)` | `var(--color-paper-3)` |
| `diff-highlight` (area) | `var(--color-ink)` | light `oklch(94% 0.07 95)`, dark `oklch(33% 0.06 95)` |

## Added tokens

| Token | Light | Dark |
|---|---|---|
| `--color-ai-wash` (AI note background, an area) | `oklch(96% 0.02 225)` | `oklch(23% 0.025 225)` |
| `--color-ai-edge` (AI note border and thin line, a line) | `oklch(62% 0.09 225)` | `oklch(72% 0.09 225)` |
| `--color-avatar-1` to `-5` | `var(--pastel-pink)`, `green`, `butter`, `sky`, `lilac` in that order | same aliases |
| `--shade-1` | `oklch(20% 0.005 260 / 0.05)` | `oklch(5% 0.005 260 / 0.4)` |
| `--shade-2` | `oklch(20% 0.005 260 / 0.14)` | `oklch(5% 0.005 260 / 0.6)` |
| `--shadow-soft` | `0 1px 2px var(--shade-1), 0 8px 24px -14px var(--shade-2)` | (one value; the shades carry the theme) |
| `--rail-w`, `--note-w`, `--leader-w` | `17rem`, `26rem`, `2.75rem` | (one value) |

`light-dark()` takes colours only, so a shadow is built from a theme-aware colour (`--shade-*`) and a fixed shape.

## Pairs that must pass (both themes; these are the new `contrast-pairs.json` entries)

| Foreground | Background | Min | Measured result |
|---|---|---|---|
| `ink`, `ink-2` | `paper`, `paper-2`, `paper-3` | 4.5 | pass |
| `muted` | `paper`, `paper-2`, `paper-3` | 4.5 | pass |
| `accent-ink` | `accent` | 4.5 | pass |
| `on-pastel` | each of the seven pastels (and so every chip role) | 4.5 | pass |
| `ink`, `muted` | `diff-add-bg`, `diff-remove-bg`, `diff-highlight-bg`, `diff-context-bg`, `ai-wash` | 4.5 | pass |
| `ink-2` | `ai-wash` | 4.5 | pass |
| `ink-rule` | `paper`, `paper-2`, `paper-3` | 3 | pass |
| `focus` | `paper`, `paper-2`, `paper-3` | 3 | pass |
| `ai-edge` | `paper`, `ai-wash` | 3 | pass |

Every pair in this table was measured; none is assumed.
