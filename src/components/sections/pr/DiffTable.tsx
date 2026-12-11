import { Fragment } from "react";
import {
  pairForSplit,
  parsePatch,
  type DiffLine,
  type Hunk,
} from "@/lib/pr/patch";
import type { ReviewThread } from "@/lib/pr/schema";
import { anchorKey } from "@/lib/pr/threads";
import { cn } from "@/lib/utils";
import { ThreadBox } from "./ThreadBox";

type Anchors = Record<string, ReviewThread[]>;

const NO_NEW_IDS: ReadonlySet<string> = new Set();

type Props = {
  path: string;
  patch: string;
  layout: "unified" | "split";
  anchors: Anchors;
  now: Date;
  idPrefix?: string;
  // Comments that came after my previous visit, from somebody else.
  newIds?: ReadonlySet<string>;
};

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

// The threads that belong under a line: RIGHT threads use its new number, LEFT threads its old one.
function threadsUnder(
  anchors: Anchors,
  line: DiffLine | null,
  sides: { left: boolean; right: boolean },
): ReviewThread[] {
  if (!line) return [];
  return [
    ...(sides.left && line.oldLine !== null
      ? (anchors[anchorKey("left", line.oldLine)] ?? [])
      : []),
    ...(sides.right && line.newLine !== null
      ? (anchors[anchorKey("right", line.newLine)] ?? [])
      : []),
  ];
}

const numberCell =
  "w-12 min-w-12 px-2 text-right align-top text-muted select-none";
const codeCell = "px-2 align-top whitespace-pre";

function ThreadRows({
  threads,
  columns,
  now,
  idPrefix,
  newIds,
}: {
  threads: ReviewThread[];
  columns: number;
  now: Date;
  idPrefix: string;
  newIds: ReadonlySet<string>;
}) {
  if (threads.length === 0) return null;
  return (
    <tr>
      <td colSpan={columns} className="bg-paper p-0">
        {/* Sticky, so a thread stays in view while a long line scrolls under it. */}
        <div className="sticky left-0 px-2 py-1">
          {threads.map((thread) => (
            <ThreadBox
              key={thread.id}
              thread={thread}
              now={now}
              idPrefix={idPrefix}
              newIds={newIds}
            />
          ))}
        </div>
      </td>
    </tr>
  );
}

function UnifiedHunk({
  hunk,
  anchors,
  now,
  idPrefix,
  newIds,
}: {
  hunk: Hunk;
  anchors: Anchors;
  now: Date;
  idPrefix: string;
  newIds: ReadonlySet<string>;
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
          <tr className={ROW[line.kind]}>
            <td className={numberCell}>{line.oldLine}</td>
            <td className={numberCell}>{line.newLine}</td>
            <td className="w-4 px-1 align-top select-none">
              <span aria-hidden="true">{SIGN[line.kind]}</span>
              <span className="sr-only">{WORD[line.kind]}</span>
            </td>
            <td className={codeCell}>{line.text}</td>
          </tr>
          <ThreadRows
            threads={threadsUnder(anchors, line, { left: true, right: true })}
            columns={4}
            now={now}
            idPrefix={idPrefix}
            newIds={newIds}
          />
        </Fragment>
      ))}
    </>
  );
}

function SplitCells({
  line,
  side,
}: {
  line: DiffLine | null;
  side: "left" | "right";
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
      <td className={cn(numberCell, ROW[line.kind])}>{number}</td>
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
  anchors,
  now,
  idPrefix,
  newIds,
}: {
  hunk: Hunk;
  anchors: Anchors;
  now: Date;
  idPrefix: string;
  newIds: ReadonlySet<string>;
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
          <tr>
            <SplitCells line={row.left} side="left" />
            <SplitCells line={row.right} side="right" />
          </tr>
          <ThreadRows
            threads={[
              ...threadsUnder(anchors, row.left, { left: true, right: false }),
              ...threadsUnder(anchors, row.right, { left: false, right: true }),
            ]}
            columns={4}
            now={now}
            idPrefix={idPrefix}
            newIds={newIds}
          />
        </Fragment>
      ))}
    </>
  );
}

// A real table: line numbers, a sign and the code. The code never wraps or gets cut; the area
// scrolls inside its own box, never the page (spec FR-026). Added and removed lines carry a sign
// character and a hidden word as well as a colour, so the meaning never depends on colour. Threads
// are extra rows under their line.
export function DiffTable({
  path,
  patch,
  layout,
  anchors,
  now,
  idPrefix = "",
  newIds = NO_NEW_IDS,
}: Props) {
  const hunks = parsePatch(patch);
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={`Changes in ${path}`}
      className="max-w-full overflow-x-auto"
    >
      <table
        data-layout={layout}
        className="w-full border-collapse font-mono text-xs"
      >
        <caption className="sr-only">Changes in {path}</caption>
        <thead className="sr-only">
          <tr>
            <th>{layout === "split" ? "Old line" : "Old line number"}</th>
            <th>{layout === "split" ? "Old code" : "New line number"}</th>
            <th>{layout === "split" ? "New line" : "Change"}</th>
            <th>{layout === "split" ? "New code" : "Code"}</th>
          </tr>
        </thead>
        <tbody>
          {hunks.map((hunk, index) =>
            layout === "split" ? (
              <SplitHunk
                key={index}
                hunk={hunk}
                anchors={anchors}
                now={now}
                idPrefix={idPrefix}
                newIds={newIds}
              />
            ) : (
              <UnifiedHunk
                key={index}
                hunk={hunk}
                anchors={anchors}
                now={now}
                idPrefix={idPrefix}
                newIds={newIds}
              />
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
