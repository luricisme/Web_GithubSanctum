"use client";

import { useEffect, useRef } from "react";
import { recordOpen } from "@/app/pr/actions";

// Tells the server I opened this pull request and saw the data loaded at `loadedAt` (research R2).
// It draws nothing. It runs after the page has mounted in a browser, not during the render, so a
// prefetch, a second tab or a crawler is not an opening. The page mounts it only for live data of
// a PR in the inbox: reading an old stored copy must not clear the badge for things not yet seen.
export function OpenTracker({
  nodeId,
  loadedAt,
}: {
  nodeId: string;
  loadedAt: string;
}) {
  const recorded = useRef<string | null>(null);
  useEffect(() => {
    // Once per load: React runs effects twice in development, and a Refresh brings a new loadedAt.
    if (recorded.current === loadedAt) return;
    recorded.current = loadedAt;
    void recordOpen({ nodeId, loadedAt });
  }, [nodeId, loadedAt]);
  return null;
}
