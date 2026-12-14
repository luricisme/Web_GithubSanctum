"use client";

import { Fragment, useState, type ReactNode } from "react";
import { pairForSplit, type DiffLine, type Hunk } from "@/lib/pr/patch";
import { anchorKey } from "@/lib/pr/threads";
import { cn } from "@/lib/utils";
import { DraftBox } from "../review/DraftBox";
import { Composer } from "../review/Composer";
import {
  commentsAt,
  useCanAdd,
  useFileComments,
} from "../review/DraftProvider";
import type { DraftCommentView } from "@/lib/review/schema";

// The rows of one file's diff, as a client component (specs/007-ai-review-line-comments/research.md
// R9): the draft review boxes, the add-a-comment button and the composer live under their lines and
// must change without a server round trip. The existing review threads still come from the server,
// already rendered (Markdown never reaches the browser), and are placed here by their anchor key.

export type ThreadNodes = Record<string, ReactNode[]>;

type Sides = { left: boolean; right: boolean };

/** What the draft knows about this file: its comments and the text of each new-side line. */
type ComposerState = {
  side: "LEFT" | "RIGHT";
  line: number;
  startLine?: number;
};

type DraftFile = {
  path: string;
  comments: readonly DraftCommentView[];
  textOfNew: Map<number, string>;
  idPrefix: string;
  /** The **+** buttons are shown: a PR I did not write, with an open draft. */
  canAdd: boolean;
  composer: ComposerState | null;
  open: (side: "LEFT" | "RIGHT", line: number, extend: boolean) => void;
  close: () => void;
};

/** The composer under its line, when this line is where it was opened. */
function composerUnder(
  draft: DraftFile,
  line: DiffLine | null,
  sides: Sides,
): ReactNode[] {
  const c = draft.composer;
  if (!c || !line) return [];
  const here =
    (c.side === "LEFT" && sides.left && line.oldLine === c.line) ||
    (c.side === "RIGHT" && sides.right && line.newLine === c.line);
  if (!here) return [];
  const replaced: string[] = [];
  if (c.side === "RIGHT")
    for (let n = c.startLine ?? c.line; n <= c.line; n += 1)
      replaced.push(draft.textOfNew.get(n) ?? "");
  return [
    <Composer
      key={`composer-${c.side}`}
      placement={{
        path: draft.path,
        side: c.side,
        line: c.line,
        startLine: c.startLine,
      }}
      replaced={replaced}
      onClose={draft.close}
    />,
  ];
}

/** The button that opens the composer on a line: always a real button, shown on hover and focus. */
function AddButton({
  draft,
  side,
  line,
}: {
  draft: DraftFile;
  side: "LEFT" | "RIGHT";
  line: number | null;
}) {
  if (!draft.canAdd || line === null) return null;
  return (
    <button
      type="button"
      data-add-comment=""
      aria-label={`Add a comment on line ${line}`}
      onClick={(event) => draft.open(side, line, event.shiftKey)}
      className="mr-1 inline-block min-w-4 cursor-pointer text-accent opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
    >
      +
    </button>
  );
}

function draftBoxesUnder(
  draft: DraftFile,
  line: DiffLine | null,
  sides: Sides,
): ReactNode[] {
  if (!line || draft.comments.length === 0) return [];
  const found: DraftCommentView[] = [
    ...(sides.left && line.oldLine !== null
      ? commentsAt(draft.comments, "LEFT", line.oldLine)
      : []),
    ...(sides.right && line.newLine !== null
      ? commentsAt(draft.comments, "RIGHT", line.newLine)
      : []),
  ];
  return found.map((comment) => {
    const from = comment.startLine ?? comment.line;
    const replaced: string[] = [];
    if (comment.suggestion !== null && comment.side === "RIGHT")
      for (let n = from; n <= comment.line; n += 1)
        replaced.push(draft.textOfNew.get(n) ?? "");
    return (
      <DraftBox
        key={`draft-${comment.id}`}
        comment={comment}
        replaced={replaced}
        idPrefix={draft.idPrefix}
      />
    );
  });
}

const ROW = {
  add: "bg-diff-add-bg text-diff-add",
  remove: "bg-diff-remove-bg text-diff-remove",
  context: "bg-diff-context-bg text-diff-context",
  note: "bg-paper-2 text-muted",
} as const;

const SIGN = { add: "+", remove: "-", context: " ", note: "" } as const;
const WORD = {
  add: "Added",
  remove: "Removed",
  context: "",
  note: "",
} as const;

const numberCell =
  "w-12 min-w-12 px-2 text-right align-top text-muted select-none";
const codeCell = "px-2 align-top whitespace-pre";

// The threads that belong under a line: RIGHT threads use its new number, LEFT threads its old one.
function threadsUnder(
  nodes: ThreadNodes,
  line: DiffLine | null,
  sides: Sides,
): ReactNode[] {
  if (!line) return [];
  return [
    ...(sides.left && line.oldLine !== null
      ? (nodes[anchorKey("left", line.oldLine)] ?? [])
      : []),
    ...(sides.right && line.newLine !== null
      ? (nodes[anchorKey("right", line.newLine)] ?? [])
      : []),
  ];
}

function UnderRows({
  nodes,
  columns,
}: {
  nodes: ReactNode[];
  columns: number;
}) {
  if (nodes.length === 0) return null;
  return (
    <tr>
      <td colSpan={columns} className="bg-paper p-0">
        {/* Sticky, so a box stays in view while a long line scrolls under it. */}
        <div className="sticky left-0 px-2 py-1">{nodes}</div>
      </td>
    </tr>
  );
}

function UnifiedHunk({
  hunk,
  threads,
  draft,
}: {
  hunk: Hunk;
  threads: ThreadNodes;
  draft: DraftFile;
}) {
  return (
    <>
      <tr className="bg-paper-2 text-muted">
        <td colSpan={4} className="px-2 py-0.5">
          {hunk.header}
        </td>
      </tr>
      {hunk.lines.map((line, index) => (
        <Fragment key={index}>
          <tr className={cn(ROW[line.kind], "group/row")}>
            <td className={numberCell}>
              {line.kind === "remove" ? (
                <AddButton draft={draft} side="LEFT" line={line.oldLine} />
              ) : null}
              {line.oldLine}
            </td>
            <td className={numberCell}>
              {line.kind !== "remove" ? (
                <AddButton draft={draft} side="RIGHT" line={line.newLine} />
              ) : null}
              {line.newLine}
            </td>
            <td className="w-4 px-1 align-top select-none">
              <span aria-hidden="true">{SIGN[line.kind]}</span>
              <span className="sr-only">{WORD[line.kind]}</span>
            </td>
            <td className={codeCell}>{line.text}</td>
          </tr>
          <UnderRows
            nodes={[
              ...threadsUnder(threads, line, { left: true, right: true }),
              ...draftBoxesUnder(draft, line, { left: true, right: true }),
              ...composerUnder(draft, line, { left: true, right: true }),
            ]}
            columns={4}
          />
        </Fragment>
      ))}
    </>
  );
}

function SplitCells({
  line,
  side,
  draft,
}: {
  line: DiffLine | null;
  side: "left" | "right";
  draft: DraftFile;
}) {
  if (!line) {
    return (
      <>
        <td className={cn(numberCell, "bg-paper-2")} />
        <td className={cn(codeCell, "bg-paper-2")} />
      </>
    );
  }
  const number = side === "left" ? line.oldLine : line.newLine;
  // On the right side a context line is context; a removed line never appears there.
  return (
    <>
      <td className={cn(numberCell, ROW[line.kind])}>
        <AddButton
          draft={draft}
          side={side === "left" ? "LEFT" : "RIGHT"}
          line={number}
        />
        {number}
      </td>
      <td className={cn(codeCell, ROW[line.kind])}>
        <span aria-hidden="true">{SIGN[line.kind]}</span>
        <span className="sr-only">{WORD[line.kind]} </span>
        {line.text}
      </td>
    </>
  );
}

function SplitHunk({
  hunk,
  threads,
  draft,
}: {
  hunk: Hunk;
  threads: ThreadNodes;
  draft: DraftFile;
}) {
  return (
    <>
      <tr className="bg-paper-2 text-muted">
        <td colSpan={4} className="px-2 py-0.5">
          {hunk.header}
        </td>
      </tr>
      {pairForSplit(hunk.lines).map((row, index) => (
        <Fragment key={index}>
          <tr className="group/row">
            <SplitCells line={row.left} side="left" draft={draft} />
            <SplitCells line={row.right} side="right" draft={draft} />
          </tr>
          <UnderRows
            nodes={[
              ...threadsUnder(threads, row.left, { left: true, right: false }),
              ...threadsUnder(threads, row.right, { left: false, right: true }),
              ...draftBoxesUnder(draft, row.left, { left: true, right: false }),
              ...draftBoxesUnder(draft, row.right, {
                left: false,
                right: true,
              }),
            ]}
            columns={4}
          />
        </Fragment>
      ))}
    </>
  );
}

export function DiffRows({
  path,
  hunks,
  layout,
  threads,
  idPrefix = "",
}: {
  path: string;
  hunks: Hunk[];
  layout: "unified" | "split";
  threads: ThreadNodes;
  idPrefix?: string;
}) {
  const comments = useFileComments(path);
  const canAdd = useCanAdd();
  const [composer, setComposer] = useState<ComposerState | null>(null);
  const draft: DraftFile = {
    path,
    comments,
    idPrefix,
    canAdd,
    composer,
    close: () => setComposer(null),
    // Shift-click on a second line of the same side extends the comment to a range (spec FR-019).
    open: (side, line, extend) =>
      setComposer((current) =>
        extend && current && current.side === side && side === "RIGHT"
          ? {
              side,
              startLine: Math.min(current.startLine ?? current.line, line),
              line: Math.max(current.line, line),
            }
          : { side, line },
      ),
    textOfNew: new Map(
      comments.length === 0 && composer === null
        ? []
        : hunks.flatMap((hunk) =>
            hunk.lines
              .filter((line) => line.newLine !== null)
              .map((line) => [line.newLine as number, line.text] as const),
          ),
    ),
  };
  return (
    <tbody>
      {hunks.map((hunk, index) =>
        layout === "split" ? (
          <SplitHunk key={index} hunk={hunk} threads={threads} draft={draft} />
        ) : (
          <UnifiedHunk
            key={index}
            hunk={hunk}
            threads={threads}
            draft={draft}
          />
        ),
      )}
    </tbody>
  );
}
