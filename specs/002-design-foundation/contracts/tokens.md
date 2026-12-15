> Amended by `specs/008-design-refresh/contracts/tokens.md` from feature 008: the values, fonts and theme rules below were replaced; names and the single-source rule stand.

# Contract: Tokens

`src/styles/tokens.css` is the only place a color, font family, size, spacing, radius, shadow or
motion value is written (constitution III, spec FR-001, FR-009). Names below are fixed by this plan;
values come from the Hallmark direction the user picks. After "lock the system", names and values
change only through a dedicated spec.

## File shape

```text
:root                                            light values; color-scheme: light dark
@media (prefers-color-scheme: dark) { :root {} } dark values for every color token
@media (prefers-reduced-motion: reduce) { :root {} } every --duration-* set to 0ms
```

No other selector in the file. No script, no `data-mode` attribute in this feature (research R4).

## Names

| Group | Tokens |
|-------|--------|
| Base color | `--color-paper`, `--color-paper-2`, `--color-paper-3`, `--color-ink`, `--color-ink-2`, `--color-muted`, `--color-rule`, `--color-accent`, `--color-accent-ink`, `--color-focus` |
| Role color | for each role in [data-model.md](../data-model.md#semanticrole): `--color-<role>` (mark) and `--color-<role>-bg` (tint), plus `--color-destructive` and `--color-destructive-bg` |
| Type | `--font-body`, `--font-display` (may equal body), `--font-mono`; sizes `--text-xs` … `--text-3xl`; line heights `--leading-tight`, `--leading-normal`; weights `--weight-regular`, `--weight-medium`, `--weight-strong` |
| Space | `--space-unit` (Tailwind `--spacing`), scale `--space-1` … `--space-12` |
| Shape | `--radius-card`, `--radius-pill`, `--radius-control`, `--rule-hair` |
| Depth | `--shadow-card`, `--shadow-pop` (either may be `none`) |
| Motion | `--duration-fast`, `--duration-base`, `--duration-slow`, `--ease-standard`, `--ease-out` |

The Hallmark scaffold supplies the base, type, space and motion groups; this feature adds the role
group and any name the inbox needs that the scaffold lacks. A new token is allowed in this feature
only; later features need a dedicated spec.

## Mappings (in `src/app/globals.css`, values are `var()` references only)

| Consumer | Mapping |
|----------|---------|
| Tailwind utilities | `@theme inline { --color-*: var(--color-*) … }` so `bg-paper`, `text-ink`, `border-rule`, `bg-ci-failing-bg`, `rounded-card`, `font-mono` work |
| shadcn variables | `--background: var(--color-paper)`, `--foreground: var(--color-ink)`, `--card: var(--color-paper-2)`, `--muted: var(--color-paper-3)`, `--muted-foreground: var(--color-muted)`, `--border: var(--color-rule)`, `--input: var(--color-ink-rule)` (a control border must reach 3:1 on paper, WCAG 1.4.11; `--color-rule` does not), `--ring: var(--color-focus)`, `--primary: var(--color-accent)`, `--primary-foreground: var(--color-accent-ink)`, `--destructive: var(--color-destructive)`, `--radius: var(--radius-control)` |

A shadcn variable not in this table is mapped to the nearest token during implementation and added
here in the same change.

## Rules

1. Every color token exists in both themes; a missing dark value fails the contrast check.
2. Role names are the ones in the data model. Adding or renaming one updates `contrast-pairs.json`.
3. Components use utilities or `var(--…)`; they never contain a literal value (checked by
   [ci-checks.md](./ci-checks.md) `check:tokens`).
4. `forced-colors: active`: borders and `outline` carry shape; no role is conveyed by fill alone.

## Contrast pairs (`src/styles/contrast-pairs.json`)

```text
[{ "fg": "--color-ink",       "bg": "--color-paper",         "min": 4.5, "note": "body text" },
 { "fg": "--color-ci-failing","bg": "--color-ci-failing-bg", "min": 4.5, "note": "badge text" },
 { "fg": "--color-focus",     "bg": "--color-paper",         "min": 3,   "note": "focus ring" }, …]
```

Minimum set: body and muted text on every paper level; accent-ink on accent; every role mark on its
tint (4.5) and on paper (3, non-text); focus on every paper level (3); diff add/remove text on
their tints (4.5). Both themes are checked for every pair.
