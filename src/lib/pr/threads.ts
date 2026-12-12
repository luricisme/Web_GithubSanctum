import type { ChangedFile, ReviewThread } from "@/lib/pr/schema";
import { parsePatch } from "@/lib/pr/patch";

// Where each review thread is shown in the Files changed view (research R5). Every thread lands
// somewhere: under its line, at the end of its file, or in the group for files that are not in the
// diff. Nothing is dropped, so the counts shown always add up.

export type FilePlacement = {
  // Threads keyed by `anchorKey`: shown as rows under that line, in the order GitHub gave them.
  anchors: Record<string, ReviewThread[]>;
  // Threads shown after the file's diff: outdated ones (no current line), and any whose line is
  // not among the lines the diff shows.
  outdated: ReviewThread[];
};

export type Placement = {
  files: Record<string, FilePlacement>;
  // Threads on a path that is not among the files (beyond the file cap, or removed from the PR).
  orphans: ReviewThread[];
};

/** `RIGHT` threads use the new line number and `LEFT` the old one. */
export const anchorKey = (side: "left" | "right", line: number) =>
  `${side}:${line}`;

export function placeThreads(
  files: readonly ChangedFile[],
  threads: readonly ReviewThread[],
): Placement {
  const shown: Record<string, Set<string>> = {};
  const placement: Placement = { files: {}, orphans: [] };
  for (const file of files) {
    const keys = new Set<string>();
    if (file.diff.kind === "text") {
      for (const hunk of parsePatch(file.diff.patch)) {
        for (const line of hunk.lines) {
          if (line.newLine !== null) keys.add(anchorKey("right", line.newLine));
          if (line.oldLine !== null) keys.add(anchorKey("left", line.oldLine));
        }
      }
    }
    shown[file.path] = keys;
    placement.files[file.path] = { anchors: {}, outdated: [] };
  }

  for (const thread of threads) {
    const file = placement.files[thread.path];
    if (!file) {
      placement.orphans.push(thread);
      continue;
    }
    const key =
      thread.isOutdated || thread.line === null
        ? null
        : anchorKey(thread.side, thread.line);
    if (key && shown[thread.path].has(key)) {
      (file.anchors[key] ??= []).push(thread);
    } else {
      file.outdated.push(thread);
    }
  }
  return placement;
}
