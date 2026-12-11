import postgres from "postgres";
import { getEnv } from "@/lib/env";

// Only one copy of the app may run the scheduler: a second copy started by hand would otherwise
// fetch and notify twice. A session-level advisory lock on a connection of its own is held for the
// process lifetime and is released by PostgreSQL when the process dies, so it never goes stale.
export const SCHEDULER_LOCK_KEY = 0x5a4e4354;

export type BackgroundLock = {
  /** True when this process now owns scheduling; false when another copy already does. */
  tryAcquire(): Promise<boolean>;
  release(): Promise<void>;
};

export function createBackgroundLock(
  url: string = getEnv().DATABASE_URL,
): BackgroundLock {
  let connection: ReturnType<typeof postgres> | undefined;
  let held = false;
  return {
    async tryAcquire() {
      if (held) return true;
      connection ??= postgres(url, { max: 1 });
      const [row] = await connection<{ locked: boolean }[]>`
        select pg_try_advisory_lock(${SCHEDULER_LOCK_KEY}) as locked`;
      held = row.locked;
      return held;
    },
    async release() {
      const current = connection;
      connection = undefined;
      held = false;
      // Closing the connection releases the lock.
      await current?.end({ timeout: 2 });
    },
  };
}
