import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { PrActionCode } from "@/lib/pr/actions";
import { EMPTY_MARKS, type PrMarks } from "@/lib/pr/schema";
import {
  prDoneItems,
  prOpenState,
  prViewedFiles,
  pullRequests,
} from "@/server/db/schema";
import type { Db } from "./cache";

// Local marks of one PR: viewed files, done items, and the open baseline's "marks since" time
// (data-model.md). Nothing here is ever sent to GitHub.

/** Deletes viewed marks whose file changed (another blob sha) or left the PR (research R7). */
export async function pruneViewed(
  db: Db,
  nodeId: string,
  files: { path: string; sha: string }[],
): Promise<void> {
  const marks = await db
    .select()
    .from(prViewedFiles)
    .where(eq(prViewedFiles.nodeId, nodeId));
  const current = new Map(files.map((file) => [file.path, file.sha]));
  const stale = marks
    .filter((mark) => current.get(mark.path) !== mark.contentSha)
    .map((mark) => mark.path);
  if (stale.length === 0) return;
  await db
    .delete(prViewedFiles)
    .where(
      and(eq(prViewedFiles.nodeId, nodeId), inArray(prViewedFiles.path, stale)),
    );
}

/** Deletes done marks whose comment or review no longer exists. */
export async function pruneDone(
  db: Db,
  nodeId: string,
  itemIds: string[],
): Promise<void> {
  const where =
    itemIds.length === 0
      ? eq(prDoneItems.nodeId, nodeId)
      : and(
          eq(prDoneItems.nodeId, nodeId),
          notInArray(prDoneItems.itemId, itemIds),
        );
  await db.delete(prDoneItems).where(where);
}

export async function readMarks(db: Db, nodeId: string): Promise<PrMarks> {
  const viewed = await db
    .select({ path: prViewedFiles.path })
    .from(prViewedFiles)
    .where(eq(prViewedFiles.nodeId, nodeId));
  const done = await db
    .select({ itemId: prDoneItems.itemId })
    .from(prDoneItems)
    .where(eq(prDoneItems.nodeId, nodeId));
  if (viewed.length === 0 && done.length === 0) return EMPTY_MARKS;
  return {
    viewed: Object.fromEntries(viewed.map((row) => [row.path, true as const])),
    done: Object.fromEntries(done.map((row) => [row.itemId, true as const])),
  };
}

/** The time after which items by others carry **New** inside the PR; null before a second visit. */
export async function readMarksSince(
  db: Db,
  nodeId: string,
): Promise<Date | null> {
  const [row] = await db
    .select({ marksSince: prOpenState.marksSince })
    .from(prOpenState)
    .where(eq(prOpenState.nodeId, nodeId));
  return row?.marksSince ?? null;
}

/**
 * Marks a file viewed (or not) at its current content: the mark stores the cached file's `sha`, so
 * it is cleared by the next load if the file changes (research R7). Refuses a PR that is not in
 * the inbox and a path that is not in the cached file list; returns the reason, or null on success.
 */
export async function setViewedMark(
  db: Db,
  input: { nodeId: string; path: string; viewed: boolean },
  now: Date,
): Promise<PrActionCode | null> {
  const [stored] = await db
    .select({ nodeId: pullRequests.nodeId })
    .from(pullRequests)
    .where(eq(pullRequests.nodeId, input.nodeId))
    .limit(1);
  if (!stored) return "not_stored";

  const [file] = await db.execute<{ sha: string }>(
    sql`select f->>'sha' as sha
        from pr_detail_cache c, jsonb_array_elements(c.payload->'files') f
        where c.node_id = ${input.nodeId} and f->>'path' = ${input.path}
        limit 1`,
  );
  if (!file) return "unknown_file";

  if (input.viewed) {
    await db
      .insert(prViewedFiles)
      .values({
        nodeId: input.nodeId,
        path: input.path,
        contentSha: file.sha,
        viewedAt: now,
      })
      .onConflictDoUpdate({
        target: [prViewedFiles.nodeId, prViewedFiles.path],
        set: { contentSha: file.sha, viewedAt: now },
      });
  } else {
    await db
      .delete(prViewedFiles)
      .where(
        and(
          eq(prViewedFiles.nodeId, input.nodeId),
          eq(prViewedFiles.path, input.path),
        ),
      );
  }
  return null;
}
