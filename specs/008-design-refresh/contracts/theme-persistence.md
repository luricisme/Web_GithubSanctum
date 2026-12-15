# Contract: Theme persistence and the toggle

Covers spec FR-010 to FR-012 and User Story 3. Data: data-model.md, "Theme choice".

## Storage

| | |
|---|---|
| Medium | `window.localStorage` of the browser profile |
| Key | `gs-theme` (exported as `THEME_KEY` from `src/lib/theme/script.ts`) |
| Values | `"light"`, `"dark"`. Absent or any other string means "follow the system". |
| Scope | this browser only. Nothing is sent to the server, set as a cookie or logged. |

## The inline script

Placed first in `<head>` in `src/app/layout.tsx`, as a blocking inline script so the attribute is set before the first paint. Its source is a string exported from `src/lib/theme/script.ts` so a unit test can run the very same text.

Behaviour, in this order:

1. Read `localStorage.getItem("gs-theme")` inside `try`.
2. If the value is exactly `"light"` or `"dark"`, set `document.documentElement.dataset.theme` to it.
3. Otherwise set nothing (the system setting applies through `color-scheme`).
4. A thrown error at any step is caught and ignored: the page renders in the system theme, no message.

It never writes storage, never reads anything but the one key, and contains no user data.

`<html>` carries `suppressHydrationWarning` because the attribute is set before React hydrates.

## The attribute

- `data-theme="light"` or `data-theme="dark"` on `<html>` forces that theme. Absent means follow the system, live.
- The token file maps the attribute to `color-scheme` (contracts/tokens.md, File format 2). No other CSS reads `data-theme`.

## The toggle (`ThemeToggle`, in the top navigation)

| Aspect | Contract |
|---|---|
| Element | a `<button type="button">` (the project's `Button`, ghost variant) |
| Name | visible text "Dark theme" (constant, so the visible label is part of the accessible name; axe `label-content-name-mismatch` checks this), plus a moon (dark) or sun (light) icon (`aria-hidden`). Below 640px only the icon shows and the text is screen-reader only |
| State | `aria-pressed="true"` when the active theme is dark; the button also looks raised (secondary variant) and the icon changes, so the state is not carried by colour alone |
| Action | on click: set `data-theme` to the **opposite of the resolved theme**, write `gs-theme` in `try`, update the label. Instant, no reload. |
| Source of truth | the attribute, read with `useSyncExternalStore` (subscribed through a `MutationObserver` on `<html>` and the `prefers-color-scheme` media query), so it stays correct when another tab or the system changes |
| Keyboard | reachable in the tab order inside the navigation; Enter and Space toggle; the shared `:focus-visible` ring shows |
| Storage failure | the attribute still changes for this visit; the next visit follows the system; no error is shown |
| Reduced motion | no transition on the switch (colours change at once) |

## Guarantees the tests check

1. With nothing stored, the page follows the emulated system setting and follows it live (the existing `theme.spec.ts` tests, unchanged).
2. With `gs-theme=dark` stored and a light system, the **first paint** is dark: the body background read at `DOMContentLoaded` already equals the dark value.
3. Clicking the toggle changes the computed page background and the toggle's label and `aria-pressed`, with no navigation.
4. After a reload and in a new browser context sharing the storage state, the choice persists; it overrides a conflicting system setting.
5. With `localStorage` replaced by an object that throws, the page loads, follows the system and the toggle still switches the theme for the visit.
6. An invalid stored value (for example `"blue"`) behaves as absent.
