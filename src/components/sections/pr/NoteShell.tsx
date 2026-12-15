"use client";

import type { ReactNode } from "react";
import type { Note, NoteSource } from "@/lib/pr/notes";
import { cn } from "@/lib/utils";

// One margin note of a file's diff (feature 008, specs/008-design-refresh/contracts/margin-notes.md):
// the card around a review thread or a draft comment. It carries the number, the shape and word of its
// source, and its line label. From 1024px, in the unified layout, CSS lifts the `.note-lift` box out of
// its row into the margin; below that, and in the split layout, it stays under its line as before.

const SHAPE: Record<NoteSource, string> = {
  // GitHub: a square. AI suggestion: a diamond. Mine: a circle (feature 002, FR-004).
  github: "rounded-control bg-pastel-grey",
  ai: "bg-pastel-sky [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]",
  mine: "rounded-pill bg-pastel-lilac",
};

const WORD: Record<NoteSource, string> = {
  github: "GitHub",
  ai: "AI suggestion",
  mine: "Mine",
};

/** The numbered mark of a note: on the code row and in the note's head, same number, same shape. */
export function NotePin({
  n,
  source,
  ...rest
}: {
  n: number;
  source: NoteSource;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid size-6 shrink-0 place-items-center text-xs font-medium text-on-pastel tabular",
        SHAPE[source],
      )}
      {...rest}
    >
      {n}
    </span>
  );
}

export function NoteShell({
  note,
  showSource,
  children,
}: {
  note: Note;
  /** A GitHub thread has no source badge of its own, so the head names it; a draft comment has one. */
  showSource: boolean;
  children: ReactNode;
}) {
  return (
    <div className="note-lift" data-note-lift={note.id}>
      <div
        data-note={note.id}
        data-note-n={note.n}
        data-note-source={note.source}
        data-note-side={note.side}
        data-range-start={note.startLine}
        data-range-end={note.endLine}
        className={cn(
          "note-card my-1 w-full max-w-prose min-w-0 rounded-card bw-hair p-3 font-sans text-base leading-normal shadow-soft",
          note.source === "ai"
            ? "border-ai-edge bg-ai-wash"
            : "border-rule bg-paper-3",
        )}
      >
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <NotePin n={note.n} source={note.source} data-note-marker="" />
          {showSource ? (
            <span className="font-medium text-ink">{WORD[note.source]}</span>
          ) : null}
          <span data-note-label="" className="ml-auto text-muted">
            {note.label}
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

/** A thread with no line in this diff: it goes to the top of the file's margin, with no number and no
 * thin line. The thread's own state chip already says "Outdated"; the head adds where it used to be. */
export function OutdatedShell({
  id,
  wasLine,
  children,
}: {
  id: string;
  wasLine: number | null;
  children: ReactNode;
}) {
  return (
    <div className="note-lift" data-note-lift={id}>
      <div
        data-note={id}
        className="note-card my-1 w-full max-w-prose min-w-0 rounded-card bw-hair border-rule bg-paper-3 p-3 font-sans text-base leading-normal shadow-soft"
      >
        {wasLine !== null ? (
          <p className="m-0 mb-2 text-muted">Was line {wasLine}</p>
        ) : null}
        {children}
      </div>
    </div>
  );
}

/** The three source marks with their words, as a legend on the files screen (and nowhere else). */
export function SourceLegend() {
  return (
    <ul
      data-source-legend=""
      aria-label="Who wrote a note"
      className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0 text-sm text-muted"
    >
      {(["github", "ai", "mine"] as const).map((source) => (
        <li key={source} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn("inline-block size-3", SHAPE[source])}
          />
          {WORD[source]}
        </li>
      ))}
    </ul>
  );
}
