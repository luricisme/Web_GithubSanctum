import { logSafe } from "@/server/log";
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
  } catch (error) {
    logSafe("could not start the background service", error);
  }
}
