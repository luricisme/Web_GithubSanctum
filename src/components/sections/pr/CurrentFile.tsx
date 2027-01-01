"use client";

import { useEffect } from "react";

// Marks the file in view in the changed-files tree (feature 015, FR-005). It sets one attribute on the links
// that the server rendered, so scrolling never renders the list of up to 3,000 files again.

// Where a section starts to count as "in view": just under the sticky tabs (scroll-mt-16 on the section).
const LINE = 80;

export function CurrentFile() {
  useEffect(() => {
    const sections = () =>
      document.querySelectorAll<HTMLElement>("details[data-file-path]");
    let picked: string | null = null;
    let frame = 0;

    const mark = (id: string) => {
      for (const link of document.querySelectorAll<HTMLElement>(
        "[data-file-tree] a",
      )) {
        if (link.getAttribute("href") !== `#${id}`) {
          link.removeAttribute("aria-current");
          continue;
        }
        if (link.hasAttribute("aria-current")) continue;
        link.setAttribute("aria-current", "true");
        // Keeps it in sight in the list's own box; scrollIntoView could move the page too.
        const list = link.closest<HTMLElement>("[data-file-tree]");
        if (!list || link.offsetParent === null) continue;
        const box = list.getBoundingClientRect();
        const row = link.getBoundingClientRect();
        if (row.top < box.top) list.scrollTop -= box.top - row.top;
        else if (row.bottom > box.bottom)
          list.scrollTop += row.bottom - box.bottom;
      }
    };

    const update = () => {
      frame = 0;
      const all = sections();
      if (all.length === 0 || all[0].offsetParent === null) return;
      // A short file near the end of the page never reaches the top, so the file that was clicked stays marked
      // until the person scrolls.
      if (picked) return mark(picked);
      // The sections are in page order, so the last one that starts above the line is found by halving.
      let low = 0;
      let high = all.length - 1;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (all[middle].getBoundingClientRect().top <= LINE) low = middle;
        else high = middle - 1;
      }
      mark(all[low].id);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const release = () => {
      picked = null;
    };
    const pick = (event: MouseEvent) => {
      const link =
        event.target instanceof Element
          ? event.target.closest("[data-file-tree] a")
          : null;
      if (!link) return;
      picked = link.getAttribute("href")?.slice(1) ?? null;
      schedule();
    };

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchmove", release, { passive: true });
    window.addEventListener("keydown", release);
    window.addEventListener("pointerdown", release);
    document.addEventListener("click", pick);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchmove", release);
      window.removeEventListener("keydown", release);
      window.removeEventListener("pointerdown", release);
      document.removeEventListener("click", pick);
    };
  }, []);
  return null;
}
