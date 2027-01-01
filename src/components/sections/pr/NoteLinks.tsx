"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Hover or focus on a note, or on one of its lines, lights both (feature 008, FR-019; feature 015, FR-006). The
// notes are rows under their lines, so there is nothing to measure or place.
export function NoteLinks({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const link = (id: string | null) => {
      for (const el of root.querySelectorAll("[data-linked]"))
        el.removeAttribute("data-linked");
      if (!id) return;
      for (const el of root.querySelectorAll<HTMLElement>(
        "tr[data-range], [data-note]",
      ))
        if (
          el.dataset.note === id ||
          (el.dataset.range ?? "").split(" ").includes(id)
        )
          el.setAttribute("data-linked", "true");
    };
    const idOf = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return null;
      const note = target.closest<HTMLElement>("[data-note]");
      if (note) return note.dataset.note ?? null;
      const row = target.closest<HTMLElement>("tr[data-range]");
      return row ? ((row.dataset.range ?? "").split(" ")[0] ?? null) : null;
    };
    const over = (e: Event) => link(idOf(e.target));
    const out = () => link(null);
    root.addEventListener("mouseover", over);
    root.addEventListener("mouseleave", out);
    root.addEventListener("focusin", over);
    root.addEventListener("focusout", out);
    return () => {
      root.removeEventListener("mouseover", over);
      root.removeEventListener("mouseleave", out);
      root.removeEventListener("focusin", over);
      root.removeEventListener("focusout", out);
    };
  }, []);

  return (
    <div ref={rootRef} className="relative">
      {children}
    </div>
  );
}
