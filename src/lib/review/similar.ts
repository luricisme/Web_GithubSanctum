import type { ReviewThread } from "@/lib/pr/schema";

// A finding that repeats a thread another reviewer already left on the same lines is marked, not
// removed. Compares the file and the overlapping lines on the same side only, never the meaning.

export type Located = {
  path: string;
  side: "LEFT" | "RIGHT";
  line: number;
  startLine?: number | null;
};

export function findSimilarThread(
  finding: Located,
  threads: readonly ReviewThread[],
): string | null {
  const from = finding.startLine ?? finding.line;
  const to = finding.line;
  for (const thread of threads) {
    // An outdated or resolved thread no longer asks anything of this diff.
    if (thread.isOutdated || thread.isResolved || thread.line === null)
      continue;
    if (thread.path !== finding.path) continue;
    if (thread.side !== (finding.side === "LEFT" ? "left" : "right")) continue;
    const threadFrom = thread.startLine ?? thread.line;
    if (threadFrom <= to && thread.line >= from) return thread.id;
  }
  return null;
}
