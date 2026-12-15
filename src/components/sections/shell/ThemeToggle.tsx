"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { THEME_KEY } from "@/lib/theme/script";

// The light or dark switch of the top bar (feature 008, contracts/theme-persistence.md). The source
// of truth is the `data-theme` attribute on <html> (set before first paint by the inline script) or,
// when there is none, the system setting; both are watched, so the label stays right when another
// tab or the system changes the theme. The visible text is the constant "Dark theme" (it is also the
// accessible name, so the label and the name match) and `aria-pressed` carries the state; the icon
// (moon or sun) and the raised look show it too. Hidden below 640px, only the icon stays.
type Theme = "light" | "dark";

const DARK = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const media = window.matchMedia(DARK);
  media.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onChange);
  };
}

function resolved(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia(DARK).matches ? "dark" : "light";
}

export function ThemeToggle() {
  // The server cannot know the stored choice, so it draws "light" and the client corrects it.
  const theme = useSyncExternalStore<Theme>(subscribe, resolved, () => "light");
  const dark = theme === "dark";
  const Icon = dark ? MoonIcon : SunIcon;
  return (
    <Button
      type="button"
      variant={dark ? "secondary" : "ghost"}
      aria-pressed={dark}
      className="px-3"
      onClick={() => {
        const next: Theme = dark ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          // Storage blocked: the theme still changes for this visit.
        }
      }}
    >
      <Icon aria-hidden="true" />
      <span className="max-sm:sr-only">Dark theme</span>
    </Button>
  );
}
