import { logSafe } from "@/server/log";
import { purgeClosedDrafts } from "@/server/review/lifecycle";
import { defaultSchedulerDeps, startScheduler } from "./scheduler";

const KEY = Symbol.for("githubsanctum.background");

type Holder = { [KEY]?: unknown };

/**
 * Starts the scheduler once per process. Never throws: a failure is logged and the heartbeat
 * tries again.
 */
export function startBackground(): void {
  try {
    const holder = globalThis as Holder;
    if (holder[KEY]) return;
    holder[KEY] = startScheduler(defaultSchedulerDeps());
    // Old read-only drafts of closed pull requests go at start-up too (feature 007, research R11).
    void purgeClosedDrafts().catch((error) =>
      logSafe("old drafts of closed pull requests were not purged", error),
    );
  } catch (error) {
    logSafe("could not start the background service", error);
  }
}
