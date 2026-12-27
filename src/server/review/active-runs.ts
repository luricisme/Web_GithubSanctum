// The review runs that are working in THIS process, by run id (specs/007-ai-review-line-comments/
// research.md R2). A `running` row with no handle here means the server restarted mid-run: the status
// reader reports it as interrupted. One run per PR is also enforced by 005's lock file; this map only
// lets the UI cancel a run and tell a live run from a dead row.

export type ActiveRun = { cancel: () => Promise<void> };
/** A review run id (a number) or `resolve:<id>` (feature 009), so the two kinds of run never collide. */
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

export async function cancelActiveRun(id: RunKey): Promise<boolean> {
  const run = runs().get(id);
  if (!run) return false;
  await run.cancel();
  return true;
}
