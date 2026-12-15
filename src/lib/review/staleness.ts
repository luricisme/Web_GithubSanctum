import { anchorsFromFiles, isAnchored, type AnchorFile } from "@/lib/ai/anchor";

// What the page knows about a draft from its last look at GitHub (specs/007-ai-review-line-comments/
// research.md R5): which comments were made against an older head (`stale`) and which have no line in
// the current diff (`notAnchored`). Both are derived every time and never stored. Pure.

export type LiveFacts = {
  headOid: string;
  isAnchored: (p: {
    path: string;
    side: "LEFT" | "RIGHT";
    line: number;
    startLine: number | null;
  }) => boolean;
};

/** The facts for a draft, from the head and the changed files the page just loaded. */
export function liveFactsFrom(
  headOid: string,
  files: readonly AnchorFile[],
): LiveFacts {
  const anchors = anchorsFromFiles(files);
  return {
    headOid,
    isAnchored: (p) =>
      isAnchored(anchors, { ...p, startLine: p.startLine ?? undefined }),
  };
}

export const isStale = (anchoredOid: string, headOid: string) =>
  anchoredOid !== headOid;
