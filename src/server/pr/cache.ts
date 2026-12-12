import { and, eq, sql } from "drizzle-orm";
import type { PrRef } from "@/lib/pr/address";
import { prDetailSchema, type PrDetail } from "@/lib/pr/schema";
import type { getDb } from "@/server/db/client";
import {
  prDetailCache,
  prDoneItems,
  prOpenState,
  prViewedFiles,
  pullRequests,
} from "@/server/db/schema";

// The stored copy of the last good live load of a PR that is open and in my fetched lists
// (research R3, data-model.md `pr_detail_cache`).

export type Db = ReturnType<typeof getDb>;

/** A copy above this many bytes is stored without its patches (research R3). */
export const MAX_STORED_BYTES = 8 * 1024 * 1024;

export type CachedDetail = { detail: PrDetail; patchesStored: boolean };

/** Every file's diff replaced by "not stored", for a copy that is too large to keep whole. */
function withoutPatches(detail: PrDetail): PrDetail {
  return {
    ...detail,
    files: detail.files.map((file) => ({
      ...file,
      diff: { kind: "none" as const, reason: "not_stored" as const },
    })),
  };
}

/** Stores (or replaces) the copy; validates it first, so a token-shaped string never lands here. */
export async function writeCache(db: Db, detail: PrDetail): Promise<void> {
  const checked = prDetailSchema.parse(detail);
  const whole = JSON.stringify(checked);
  const tooLarge = Buffer.byteLength(whole) > MAX_STORED_BYTES;
  const payload = tooLarge ? withoutPatches(checked) : checked;
  const values = {
    nodeId: checked.nodeId,
    owner: checked.owner,
    repo: checked.repo,
    number: checked.number,
    headOid: checked.headOid,
    loadedAt: new Date(checked.loadedAt),
    patchesStored: !tooLarge,
    payload,
  };
  await db
    .insert(prDetailCache)
    .values(values)
    .onConflictDoUpdate({ target: prDetailCache.nodeId, set: values });
}

/** The stored copy of the PR at this address, matched without regard to case. */
export async function readCache(
  db: Db,
  ref: PrRef,
): Promise<CachedDetail | undefined> {
  const [row] = await db
    .select()
    .from(prDetailCache)
    .where(
      and(
        sql`lower(${prDetailCache.owner}) = lower(${ref.owner})`,
        sql`lower(${prDetailCache.repo}) = lower(${ref.repo})`,
        eq(prDetailCache.number, ref.number),
      ),
    )
    .limit(1);
  if (!row) return undefined;
  const parsed = prDetailSchema.safeParse(row.payload);
  return parsed.success
    ? { detail: parsed.data, patchesStored: row.patchesStored }
    : undefined;
}

/** The node ids stored for this address, in the inbox rows or the stored copies. */
async function nodeIdsFor(db: Db, ref: PrRef): Promise<string[]> {
  const fromRows = await db
    .select({ id: pullRequests.nodeId })
    .from(pullRequests)
    .where(
      and(
        sql`lower(${pullRequests.owner}) = lower(${ref.owner})`,
        sql`lower(${pullRequests.repo}) = lower(${ref.repo})`,
        eq(pullRequests.number, ref.number),
      ),
    );
  const fromCache = await db
    .select({ id: prDetailCache.nodeId })
    .from(prDetailCache)
    .where(
      and(
        sql`lower(${prDetailCache.owner}) = lower(${ref.owner})`,
        sql`lower(${prDetailCache.repo}) = lower(${ref.repo})`,
        eq(prDetailCache.number, ref.number),
      ),
    );
  return [...new Set([...fromRows, ...fromCache].map((row) => row.id))];
}

/** Deletes the stored copy, the open baseline and the marks of one PR (data-model P1). */
export async function deleteForNode(db: Db, nodeId: string): Promise<void> {
  await db.delete(prDetailCache).where(eq(prDetailCache.nodeId, nodeId));
  await db.delete(prOpenState).where(eq(prOpenState.nodeId, nodeId));
  await db.delete(prViewedFiles).where(eq(prViewedFiles.nodeId, nodeId));
  await db.delete(prDoneItems).where(eq(prDoneItems.nodeId, nodeId));
}

/** Same, for the PR at an address (a live load that found it merged or closed). */
export async function deleteForRef(db: Db, ref: PrRef): Promise<void> {
  for (const nodeId of await nodeIdsFor(db, ref)) {
    await deleteForNode(db, nodeId);
  }
}
