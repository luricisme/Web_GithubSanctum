# Contract: HairlineFigure (the single wrapper)

`src/components/illustrations/HairlineFigure.tsx` is the only file that may import a Hairline figure
or the engine (constitution V). Screens use the wrapper, never the figure.

## Props

| Prop | Type | Rules |
|------|------|-------|
| `figure` | `"empty"` (union of the figures in this feature; one member) | Selects the figure. |
| `label` | string \| undefined | Accessible description. Omitted means decorative: `aria-hidden="true"`, no focusable content. |
| `className` | string \| undefined | Layout only (size, margin through tokens). No color. |

## Behaviour

1. **Lazy**: the figure code is a separate chunk loaded by a dynamic `import()` after the page
   renders, and is absent from the initial JavaScript of `/` (checked by the bundle-size step in
   `quickstart.md`). The root carries `data-state="loading" | "ready" | "failed"`.
2. **No layout shift**: the wrapper renders a box with a fixed aspect ratio before the figure
   loads; loading it changes no layout.
3. **Colors**: stroke and accents come from `currentColor`, `--color-ink-2` and `--color-accent`.
   No literal color inside the wrapper or the figure source.
4. **Reduced motion**: with `prefers-reduced-motion: reduce` the figure draws one static frame and
   attaches no pointer or animation loop.
5. **Failure**: if the figure fails to load, the wrapper renders nothing visible; the surrounding
   empty-state text and actions are unaffected.
6. **One per screen**: `InboxState` renders the wrapper only for the four `empty-*` states. A
   Playwright check counts `[data-hairline-figure]` per view and requires 1 on empty states and 0
   elsewhere.

## Where it may be used

Hero, empty, onboarding and error screens only. This feature uses it on the four inbox empty states;
`failed` is left without a figure by decision (spec Assumptions).
