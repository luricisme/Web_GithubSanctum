import { eq } from "drizzle-orm";
import { nextOpenState } from "@/lib/pr/new-items";
import { prOpenState } from "@/server/db/schema";
import type { Db } from "./cache";

// The open baseline of one PR (data-model.md `pr_open_state`, research R2). `recordOpen` is the only
// writer: a render, a prefetch or a second tab is not an opening.

/** Records an opening whose data was loaded from GitHub at `loadedAt`; returns the new baseline. */
export async function recordOpenState(
  db: Db,
  nodeId: string,
  loadedAt: Date,
): Promise<{ openedAt: Date; marksSince: Date | null }> {
  return db.transaction(async (tx) => {
    const [previous] = await tx
      .select({
        openedAt: prOpenState.openedAt,
        marksSince: prOpenState.marksSince,
      })
      .from(prOpenState)
      .where(eq(prOpenState.nodeId, nodeId))
      .for("update");
    const next = nextOpenState(previous ?? null, loadedAt);
    await tx
      .insert(prOpenState)
      .values({ nodeId, ...next })
      .onConflictDoUpdate({ target: prOpenState.nodeId, set: next });
    return next;
  });
}
