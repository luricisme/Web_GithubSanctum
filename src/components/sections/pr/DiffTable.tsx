import { highlightHunks } from "@/lib/pr/highlight";
import { parsePatch } from "@/lib/pr/patch";
import type { ReviewThread } from "@/lib/pr/schema";
import { cn } from "@/lib/utils";
import { DiffRows, type ThreadMeta, type ThreadNodes } from "./DiffRows";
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
  /** The browser may skip this diff while it is out of sight (a PR of many files). */
  skipUnseen?: boolean;
  /** No syntax colours: on a PR of many files they made the page a quarter heavier (research R15). */
  plain?: boolean;
};

// A real table: line numbers, a sign and the code. A long line wraps and keeps its indentation, it is
// never cut with an ellipsis, so the page never scrolls sideways (feature 008, spec FR-003; this
// replaces feature 004's "scrolls inside its own box"). The region stays focusable and keeps its own
// scroll below 1024px, where a very long token could still matter; from 1024px it does not scroll. Added and
// removed lines carry a sign
// character and a hidden word as well as a colour, so the meaning never depends on colour. Threads
// are extra rows under their line. This file stays on the server: it parses the patch and renders
// every review thread (Markdown stays out of the browser), then hands the rows to `DiffRows`, a
// client component, which also holds the draft review boxes (feature 007, research R9).
export function DiffTable({
  path,
  patch,
  layout,
  anchors,
  now,
  idPrefix = "",
  newIds = NO_NEW_IDS,
  skipUnseen = false,
  plain = false,
}: Props) {
  const parsed = parsePatch(patch);
  const hunks = plain ? parsed : highlightHunks(path, parsed);
  const threads: ThreadNodes = Object.fromEntries(
    Object.entries(anchors).map(([key, list]) => [
      key,
      list.map((thread) => ({
        id: thread.id,
        node: (
          <ThreadBox
            key={thread.id}
            thread={thread}
            now={now}
            idPrefix={idPrefix}
            newIds={newIds}
            bare
          />
        ),
      })),
    ]),
  );
  // What the client needs to number the notes: where each thread sits. Placed threads always have a
  // current line (the outdated ones are laid out elsewhere).
  const threadMeta: ThreadMeta[] = Object.values(anchors)
    .flat()
    .map((thread) => ({
      id: thread.id,
      side: thread.side,
      startLine: thread.startLine ?? thread.line ?? 1,
      endLine: thread.line ?? 1,
      order: Date.parse(thread.comments[0]?.createdAt ?? "") || 0,
    }));
  // A skipped diff takes its height from its rows until it is first shown, so the scrollbar stays steady.
  // That height is wrong for a diff with notes, and below 1024px, where most lines wrap: never skipped.
  const rows = hunks.reduce((sum, hunk) => sum + 1 + hunk.lines.length, 0);
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={`Changes in ${path}`}
      className={cn(
        "max-w-full overflow-x-auto lg:overflow-visible",
        skipUnseen && "lg:not-has-[[data-note]]:[content-visibility:auto]",
      )}
      style={
        skipUnseen
          ? { containIntrinsicHeight: `auto calc(${rows} * var(--line-code))` }
          : undefined
      }
    >
      <table
        data-layout={layout}
        className="w-full border-collapse font-mono text-sm leading-(--line-code)"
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
        <DiffRows
          path={path}
          hunks={hunks}
          layout={layout}
          threads={threads}
          threadMeta={threadMeta}
          idPrefix={idPrefix}
        />
      </table>
    </div>
  );
}
