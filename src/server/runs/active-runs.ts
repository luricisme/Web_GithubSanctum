// The review runs that are working in THIS process, by run id (specs/007-ai-review-line-comments/
// research.md R2). A `running` row with no handle here means the server restarted mid-run: the status
// reader reports it as interrupted. One run per PR is also enforced by 005's lock file; this map only
// lets the UI cancel a run and tell a live run from a dead row.

import { isAlive } from "@/server/ai/process-tree";

export type ActiveRun = {
  cancel: () => Promise<void>;
  /** Names it in the desktop app's question before quitting. Left out: it may be stopped unasked. */
  what?: string;
};
/**
 * A review run id (a number) or `resolve:<id>` (feature 009), so the two kinds of run never collide;
 * `check:` for a quick check and `push:` for a commit and its push.
 */
export type RunKey = number | string;

const globalKey = Symbol.for("sanctum.review.active-runs");
type Holder = { [globalKey]?: Map<RunKey, ActiveRun> };

// Kept on globalThis: the Next.js dev server may load this module more than once.
function runs(): Map<RunKey, ActiveRun> {
  const holder = globalThis as unknown as Holder;
  return (holder[globalKey] ??= new Map());
}

export const registerRun = (id: RunKey, run: ActiveRun) =>
  void runs().set(id, run);
export const unregisterRun = (id: RunKey) => void runs().delete(id);
export const isLiveRun = (id: RunKey) => runs().has(id);

/** The AI runs and pushes under way, as sentences (feature 014, FR-024). */
export const busySentences = (): string[] =>
  [...runs().values()].flatMap((run) => run.what ?? []);

export async function cancelActiveRun(id: RunKey): Promise<boolean> {
  const run = runs().get(id);
  if (!run) return false;
  await run.cancel();
  return true;
}

/** Copilot runs that may work at the same time across PRs, in this process (REVIEW.md finding 11). */
export const MAX_CONCURRENT_RUNS = 3;

/** Quick checks and pushes are registered here too and do not count. */
export const atRunLimit = () =>
  [...runs().keys()].filter((key) => !/^(check|push):/.test(String(key)))
    .length >= MAX_CONCURRENT_RUNS;

/**
 * A `running` row is dead when this process owns it and has no handle for it, or its owner is gone. Another live
 * process (a dev server beside the background app) keeps its own runs.
 */
export const isDeadRun = (
  row: { id: number; ownerPid: number | null },
  isLive: (id: number) => boolean,
) =>
  !isLive(row.id) &&
  (row.ownerPid === null ||
    row.ownerPid === process.pid ||
    !isAlive(row.ownerPid));
