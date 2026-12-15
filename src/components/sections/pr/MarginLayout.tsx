"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Feature 008, User Story 2 (specs/008-design-refresh/contracts/margin-notes.md). The notes stay in
// the DOM as rows under their lines (so reading order, the tab order and the narrow layout are
// unchanged). From 1024px in the unified layout CSS lifts each note into the margin, level with its
// line when the line does not wrap; this component then measures the rows, moves a note down when
// the one above is in the way, draws the thin lines and the bracket, and links a note and its lines
// when either is hovered or focused. It does nothing below 1024px, and nothing to a closed file.

const GAP = 8;
const SVG_NS = "http://www.w3.org/2000/svg";

type Range = { first: HTMLElement; last: HTMLElement };

function ranges(root: HTMLElement) {
  const found = new Map<string, Range>();
  for (const row of root.querySelectorAll<HTMLElement>("tr[data-range]")) {
    for (const id of (row.dataset.range ?? "").split(" ")) {
      const known = found.get(id);
      if (known) known.last = row;
      else found.set(id, { first: row, last: row });
    }
  }
  return found;
}

function path(kind: "leader" | "bracket", id: string, d: string) {
  const el = document.createElementNS(SVG_NS, "path");
  el.setAttribute(`data-${kind}`, id);
  el.setAttribute("d", d);
  return el;
}

function place(root: HTMLElement, svg: SVGSVGElement) {
  svg.replaceChildren();
  const lifts = [...root.querySelectorAll<HTMLElement>("[data-note-lift]")];
  root.toggleAttribute("data-has-notes", lifts.length > 0);
  // The stylesheet decides where the margin applies (from 1024px, unified layout, a file with notes):
  // a lifted note is absolutely positioned, an inline one is not.
  const on =
    lifts.length > 0 && getComputedStyle(lifts[0]).position === "absolute";
  for (const lift of lifts) {
    lift.style.top = "";
    lift.style.height = "";
    lift.style.marginTop = "";
    const card = lift.querySelector<HTMLElement>("[data-note]");
    if (card) card.style.marginTop = "";
  }
  root.style.minHeight = "";
  if (!on) return;

  const base = root.getBoundingClientRect();
  const table = root.querySelector("table");
  if (!table || root.offsetParent === null) return;
  const tableBox = table.getBoundingClientRect();
  const codeRight = tableBox.right - base.left;
  const tableTop = tableBox.top - base.top;
  const byId = ranges(root);

  const items = lifts
    .map((lift, order) => {
      const id = lift.dataset.noteLift ?? "";
      const range = byId.get(id);
      const card = lift.querySelector<HTMLElement>("[data-note]");
      if (!card) return null;
      const top = range
        ? range.first.getBoundingClientRect().top - base.top
        : null;
      const bottom = range
        ? range.last.getBoundingClientRect().bottom - base.top
        : null;
      // Every measurement is taken before any style is written, so the pass costs one layout, not one
      // per note (50 comments on a file was the INP case of feature 007).
      return {
        lift,
        card,
        id,
        order,
        top,
        bottom,
        height: card.offsetHeight,
        left: card.getBoundingClientRect().left - base.left,
      };
    })
    .filter((item) => item !== null);
  // Notes with a line go in line order, so each stays level with its line; a note with no line
  // (outdated) goes after the last of them.
  items.sort(
    (a, b) =>
      (a.top ?? Infinity) - (b.top ?? Infinity) ||
      Number(a.card.dataset.noteN) - Number(b.card.dataset.noteN) ||
      a.order - b.order,
  );

  let floor = tableTop;
  let end = 0;
  for (const item of items) {
    const { lift, card, id, top, bottom, height, left } = item;
    const wanted = top ?? floor;
    const shift = Math.max(0, floor - wanted);
    const own = height + shift + 8;
    const span = top !== null && bottom !== null ? bottom - top : 0;
    lift.style.top = `${wanted}px`;
    lift.style.marginTop = "0";
    card.style.marginTop = `${shift + 4}px`;
    lift.style.height = `${Math.max(own, span)}px`;
    floor = wanted + shift + height + 4 + GAP;
    end = Math.max(end, wanted + own);
    if (top === null || bottom === null) continue;

    // The thin line leaves the middle of the bracket (a range) or of the row (one line).
    const x = codeRight + 6;
    const middle = (top + bottom) / 2;
    const toY = wanted + shift + 4 + 20;
    if (bottom - top > 40)
      svg.append(
        path("bracket", id, `M${x - 4} ${top + 2}H${x}V${bottom - 2}H${x - 4}`),
      );
    svg.append(path("leader", id, `M${x} ${middle}L${left} ${toY}`));
  }
  // The wrapper must hold the last note, so a tall note never runs into the next file.
  root.style.minHeight = `${Math.ceil(end)}px`;
}

export function MarginLayout({
  margin,
  hasThreads,
  children,
}: {
  /** The unified layout: the only one with a margin. */
  margin: boolean;
  hasThreads: boolean;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const svg = svgRef.current;
    if (!root || !svg) return;
    let frame = 0;
    const run = () => {
      frame = 0;
      place(root, svg);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(run);
    };
    run();
    const sizes = new ResizeObserver(schedule);
    sizes.observe(root);
    for (const card of root.querySelectorAll("[data-note]"))
      sizes.observe(card);
    // A note added, edited or removed (drafts) changes what there is to place and to watch.
    const changes = new MutationObserver((records) => {
      // Drawing the thin lines is itself a change inside the root; it must not trigger another pass.
      if (records.every((record) => svg.contains(record.target))) return;
      for (const card of root.querySelectorAll("[data-note]"))
        sizes.observe(card);
      schedule();
    });
    changes.observe(root, { childList: true, subtree: true });
    root.addEventListener("toggle", schedule, true);
    window.addEventListener("resize", schedule);
    void document.fonts?.ready.then(schedule);

    // Hover or focus on a note, or on one of its rows, lights both and the thin line.
    const link = (id: string | null) => {
      for (const el of root.querySelectorAll("[data-linked]"))
        el.removeAttribute("data-linked");
      if (!id) return;
      const range = ranges(root).get(id);
      if (range) {
        for (const row of root.querySelectorAll<HTMLElement>("tr[data-range]"))
          if ((row.dataset.range ?? "").split(" ").includes(id))
            row.setAttribute("data-linked", "true");
      }
      for (const el of root.querySelectorAll<HTMLElement>(
        `[data-note], [data-leader], [data-bracket]`,
      ))
        if (
          el.dataset.note === id ||
          el.dataset.leader === id ||
          el.dataset.bracket === id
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
      if (frame) cancelAnimationFrame(frame);
      sizes.disconnect();
      changes.disconnect();
      root.removeEventListener("toggle", schedule, true);
      window.removeEventListener("resize", schedule);
      root.removeEventListener("mouseover", over);
      root.removeEventListener("mouseleave", out);
      root.removeEventListener("focusin", over);
      root.removeEventListener("focusout", out);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className="relative"
      data-margin={margin ? "on" : "off"}
      data-has-notes={hasThreads ? "" : undefined}
    >
      {children}
      <svg
        ref={svgRef}
        data-leaders=""
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 hidden size-full",
          margin && "lg:block",
        )}
      />
    </div>
  );
}
