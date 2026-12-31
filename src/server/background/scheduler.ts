import { eq } from "drizzle-orm";
import { isDue, mostRecentInstant } from "@/lib/settings/schedule";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { fetchRuns } from "@/server/db/schema";
import {
  defaultDeps,
  recoverStaleRuns,
  runFetch,
  startFetch,
  type FetchDeps,
} from "@/server/inbox/fetch-run";
import { readLastGoodRun } from "@/server/db/inbox-store";
import { logSafe } from "@/server/log";
import { getSettings } from "@/server/settings/store";
import { createBackgroundLock, type BackgroundLock } from "./lock";
import { applyDefaultAutostart } from "@/server/autostart";

// The daily fetch (contracts/background-service.md, "Scheduler"). A 60-second heartbeat compares
// wall-clock time with the fetch time, so a sleeping computer or a changed clock needs no timer
// arithmetic: the first heartbeat after waking sees an instant that was never attempted and runs one
// catch-up fetch.

const HEARTBEAT_MS = 60_000;
const FIRST_CHECK_MS = 10_000;
const ON_TIME_MS = 5 * 60 * 1000;

export type TickResult =
  | "no_token"
  | "not_due"
  | "already_running"
  | "already_attempted"
  | "rate_limited"
  | "ran";

export type SchedulerDeps = {
  now: () => Date;
  lock: BackgroundLock;
  fetchDeps: () => FetchDeps;
  /** Runs once, the first time the settings row is created (the default sign-in start). */
  onFirstRun?: () => Promise<void>;
};

/** Instants already attempted for the day of `instant`, whatever their result. */
async function recordedInstantsAt(instant: Date): Promise<Date[]> {
  const rows = await getDb()
    .select({ at: fetchRuns.scheduledFor })
    .from(fetchRuns)
    .where(eq(fetchRuns.scheduledFor, instant));
  return rows.flatMap((row) => (row.at ? [row.at] : []));
}

/**
 * One heartbeat: fails stuck runs, and starts and runs the fetch when the most recent instant is
 * due. A failed run is not retried here; the next attempt is the next instant, a restart that
 * finds the instant never attempted, or the user pressing Refresh.
 */
export async function tick(
  deps: Pick<SchedulerDeps, "now" | "fetchDeps">,
): Promise<TickResult> {
  const at = deps.now();
  await recoverStaleRuns(at);
  const fetchDeps = deps.fetchDeps();
  if (!fetchDeps.getClient()) return "no_token";

  const { settings } = await getSettings();
  const instant = mostRecentInstant(at, settings.fetchTime);
  const lastGood = await readLastGoodRun();
  const due = isDue({
    now: at,
    fetchTime: settings.fetchTime,
    lastGoodFetchAt: lastGood?.finishedAt ?? null,
    recordedInstants: await recordedInstantsAt(instant),
  });
  if (!due) return "not_due";

  const trigger =
    at.getTime() - instant.getTime() < ON_TIME_MS ? "scheduled" : "catch_up";
  const started = await startFetch(trigger, instant, fetchDeps);
  if (started.status === "started") {
    await runFetch(started.runId, fetchDeps);
    return "ran";
  }
  if (started.status === "not_connected") return "no_token";
  return started.status;
}

export type Scheduler = {
  /** One heartbeat now; never throws. Used by the timers and by tests. */
  beat(): Promise<void>;
  stop(): Promise<void>;
};

export function createScheduler(deps: SchedulerDeps): Scheduler {
  let owner = false;
  let busy = false;
  let stopped = false;

  async function beat(): Promise<void> {
    if (busy || stopped) return;
    busy = true;
    try {
      if (!owner) {
        // Another copy of the app owns scheduling; ask again next time in case it has gone.
        if (!(await deps.lock.tryAcquire())) return;
        owner = true;
        const { created } = await getSettings();
        if (created) await deps.onFirstRun?.();
      }
      await tick(deps);
    } catch (error) {
      logSafe("scheduler heartbeat failed", error);
    } finally {
      busy = false;
    }
  }

  return {
    beat,
    async stop() {
      stopped = true;
      await deps.lock.release();
    },
  };
}

/** The scheduler with its timers: a first check after 10 seconds, then every 60 seconds. */
export function startScheduler(deps: SchedulerDeps): Scheduler {
  const scheduler = createScheduler(deps);
  const first = setTimeout(() => void scheduler.beat(), FIRST_CHECK_MS);
  const every = setInterval(() => void scheduler.beat(), HEARTBEAT_MS);
  // The server keeps the process alive; the timers must not.
  first.unref();
  every.unref();
  return {
    beat: scheduler.beat,
    async stop() {
      clearTimeout(first);
      clearInterval(every);
      await scheduler.stop();
    },
  };
}

export function defaultSchedulerDeps(
  over: Partial<SchedulerDeps> = {},
): SchedulerDeps {
  return {
    now: clockNow,
    lock: createBackgroundLock(),
    fetchDeps: defaultDeps,
    onFirstRun: () => applyDefaultAutostart(),
    ...over,
  };
}
