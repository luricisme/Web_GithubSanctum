import { parsePatch } from "@/lib/pr/patch";
import type { ReviewThread } from "@/lib/pr/schema";
import { DiffRows, type ThreadNodes } from "./DiffRows";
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

// A real table: line numbers, a sign and the code. The code never wraps or gets cut; the area
// scrolls inside its own box, never the page (spec FR-026). Added and removed lines carry a sign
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
}: Props) {
  const hunks = parsePatch(patch);
  const threads: ThreadNodes = Object.fromEntries(
    Object.entries(anchors).map(([key, list]) => [
      key,
      list.map((thread) => (
        <ThreadBox
          key={thread.id}
          thread={thread}
          now={now}
          idPrefix={idPrefix}
          newIds={newIds}
        />
      )),
    ]),
  );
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
        <DiffRows
          path={path}
          hunks={hunks}
          layout={layout}
          threads={threads}
          idPrefix={idPrefix}
        />
      </table>
    </div>
  );
}
