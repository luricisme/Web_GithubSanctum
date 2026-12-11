"use server";

import { revalidatePath } from "next/cache";
import { now as clockNow } from "@/server/clock";
import { startRefresh as start } from "@/server/inbox/fetch-run";
import { logSafe } from "@/server/log";

export type RefreshResult =
  | { status: "started" | "already_running" }
  | { status: "rate_limited"; retryAt: string; retryInMs: number }
  | { status: "not_connected" }
  | { status: "unavailable" };

/**
 * Starts a fetch and returns at once; the page polls /api/fetch/status for the end. It reads from
 * GitHub only: no write, no AI run (spec FR-012). It never returns or logs an exception object.
 */
export async function startRefresh(): Promise<RefreshResult> {
  try {
    const result = await start();
    switch (result.status) {
      case "started":
        return { status: "started" };
      case "already_running":
      case "already_attempted":
        return { status: "already_running" };
      case "not_connected":
        return { status: "not_connected" };
      case "rate_limited":
        return {
          status: "rate_limited",
          retryAt: result.retryAt.toISOString(),
          retryInMs: Math.max(
            0,
            result.retryAt.getTime() - clockNow().getTime(),
          ),
        };
    }
  } catch (error) {
    logSafe("refresh could not start", error);
    revalidatePath("/");
    return { status: "unavailable" };
  }
}
