"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Props = {
  figure: "empty";
  // Accessible description. Omitted means decorative: aria-hidden, nothing focusable.
  label?: string;
  // Layout only (size, margin through tokens). No colour.
  className?: string;
};

type State = "loading" | "ready" | "failed";

// The single wrapper for Hairline figures (constitution V, contracts/hairline-figure.md). Only
// this file may import the figure or the engine, and only InboxState.tsx may use this wrapper.
// The figure's code is a separate chunk, loaded after the page renders; a fixed-ratio box is
// reserved first, so loading it shifts nothing. If the load fails the box is hidden and the
// surrounding text and actions are unaffected. Colours reach the engine through the
// --hairline-* variables set from tokens in globals.css.
export function HairlineFigure({ label, className }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;

    import("./empty-inbox-figure.js")
      .then(({ start }) => {
        if (cancelled) return;
        const still = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        destroy = start(element, { still }).destroy;
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("failed");
      });

    return () => {
      cancelled = true;
      destroy?.();
    };
  }, []);

  return (
    <div
      ref={host}
      data-hairline="empty"
      data-hairline-figure=""
      data-state={state}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "aspect-5/4 w-full max-w-60",
        state === "failed" && "hidden",
        className,
      )}
    />
  );
}
