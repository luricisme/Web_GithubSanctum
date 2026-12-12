import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { EMPTY_ACTIVITY } from "@/lib/pr/new-items";
import { getDb } from "@/server/db/client";
import {
  fetchRuns,
  knownRepositories,
  prDetailCache,
  prDoneItems,
  prOpenState,
  prViewedFiles,
  pullRequests,
} from "@/server/db/schema";
import type {
  AccessibleRepository,
  PullRequestRecord,
  ReviewRecord,
} from "@/server/github";
import type { PrSnapshot } from "./diff";

type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Executor = Db | Tx;

export type StoredPr = typeof pullRequests.$inferSelect;
export type StoredRun = typeof fetchRuns.$inferSelect;
export type StoredRepository = typeof knownRepositories.$inferSelect;

const CHUNK = 200;

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK)
    out.push(items.slice(i, i + CHUNK));
  return out;
}

export async function readSnapshots(executor: Executor): Promise<PrSnapshot[]> {
  const rows = await executor
    .select({
      list: pullRequests.list,
      nodeId: pullRequests.nodeId,
      owner: pullRequests.owner,
      repo: pullRequests.repo,
      reviewReason: pullRequests.reviewReason,
      commentsCount: pullRequests.commentsCount,
      reviewsCount: pullRequests.reviewsCount,
    })
    .from(pullRequests);
  return rows.map((row) => ({
    ...row,
    list: row.list as PrSnapshot["list"],
    reviewReason: row.reviewReason as PrSnapshot["reviewReason"],
  }));
}

export function toSnapshots(
  mine: PullRequestRecord[],
  review: ReviewRecord[],
): PrSnapshot[] {
  return [
    ...mine.map((pr) => ({
      list: "mine" as const,
      nodeId: pr.nodeId,
      owner: pr.owner,
      repo: pr.repo,
      reviewReason: null,
      commentsCount: pr.commentsCount,
      reviewsCount: pr.reviewsCount,
    })),
    ...review.map((pr) => ({
      list: "review" as const,
      nodeId: pr.nodeId,
      owner: pr.owner,
      repo: pr.repo,
      reviewReason: pr.reviewReason,
      commentsCount: pr.commentsCount,
      reviewsCount: pr.reviewsCount,
    })),
  ];
}

function toRow(
  list: "mine" | "review",
  reviewReason: ReviewRecord["reviewReason"] | null,
  pr: PullRequestRecord,
  runId: number,
): typeof pullRequests.$inferInsert {
  return {
    list,
    nodeId: pr.nodeId,
    reviewReason,
    owner: pr.owner,
    repo: pr.repo,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    authorLogin: pr.authorLogin,
    headRef: pr.headRef,
    baseRef: pr.baseRef,
    isDraft: pr.isDraft,
    ciState: pr.ciState,
    reviewState: pr.reviewState,
    unresolvedThreads: pr.unresolvedThreads,
    changedFiles: pr.changedFiles,
    additions: pr.additions,
    deletions: pr.deletions,
    commentsCount: pr.commentsCount,
    reviewsCount: pr.reviewsCount,
    updatedAt: pr.updatedAt,
    activity: pr.activity ?? EMPTY_ACTIVITY,
    runId,
  };
}

/**
 * Replaces the stored lists as a whole, inside the caller's transaction (spec FR-011): the old
 * rows go and the new ones come, or nothing changes. `repositories` is null when the repository
 * listing failed, which leaves the last known list in place.
 */
export async function replaceInbox(
  tx: Tx,
  input: {
    runId: number;
    mine: PullRequestRecord[];
    review: ReviewRecord[];
    repositories: AccessibleRepository[] | null;
    now: Date;
    /** The run is `success`: the lists are whole, so local PR data of absent PRs can go (P1a). */
    complete: boolean;
  },
): Promise<void> {
  await tx.delete(pullRequests);
  const rows = [
    ...input.mine.map((pr) => toRow("mine", null, pr, input.runId)),
    ...input.review.map((pr) =>
      toRow("review", pr.reviewReason, pr, input.runId),
    ),
  ];
  for (const part of chunks(rows)) await tx.insert(pullRequests).values(part);

  if (input.complete) {
    const stillListed = sql`(select ${pullRequests.nodeId} from ${pullRequests})`;
    await tx
      .delete(prDetailCache)
      .where(sql`${prDetailCache.nodeId} not in ${stillListed}`);
    await tx
      .delete(prOpenState)
      .where(sql`${prOpenState.nodeId} not in ${stillListed}`);
    await tx
      .delete(prViewedFiles)
      .where(sql`${prViewedFiles.nodeId} not in ${stillListed}`);
    await tx
      .delete(prDoneItems)
      .where(sql`${prDoneItems.nodeId} not in ${stillListed}`);
  }

  if (input.repositories) {
    await tx.delete(knownRepositories);
    const repos = input.repositories.map((repo) => ({
      owner: repo.owner,
      name: repo.name,
      isPrivate: repo.isPrivate,
      isArchived: repo.isArchived,
      lastSeenAt: input.now,
    }));
    for (const part of chunks(repos)) {
      await tx.insert(knownRepositories).values(part).onConflictDoNothing();
    }
  }
}

export async function readRows(
  executor: Executor = getDb(),
): Promise<StoredPr[]> {
  return executor.select().from(pullRequests);
}

export async function readKnownRepositories(
  executor: Executor = getDb(),
): Promise<StoredRepository[]> {
  return executor
    .select()
    .from(knownRepositories)
    .orderBy(knownRepositories.owner, knownRepositories.name);
}

export async function readLatestRuns(
  limit: number,
  executor: Executor = getDb(),
): Promise<StoredRun[]> {
  return executor
    .select()
    .from(fetchRuns)
    .orderBy(desc(fetchRuns.id))
    .limit(limit);
}

/** The most recent run that stored data (`success` or `partial`), if any. */
export async function readLastGoodRun(
  executor: Executor = getDb(),
): Promise<StoredRun | undefined> {
  const [run] = await executor
    .select()
    .from(fetchRuns)
    .where(inArray(fetchRuns.status, ["success", "partial"]))
    .orderBy(desc(fetchRuns.id))
    .limit(1);
  return run;
}

export async function hasEarlierGoodRun(
  executor: Executor,
  runId: number,
): Promise<boolean> {
  const rows = await executor
    .select({ id: fetchRuns.id })
    .from(fetchRuns)
    .where(
      and(
        inArray(fetchRuns.status, ["success", "partial"]),
        sql`${fetchRuns.id} <> ${runId}`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function readRunById(
  runId: number,
  executor: Executor = getDb(),
): Promise<StoredRun | undefined> {
  const [run] = await executor
    .select()
    .from(fetchRuns)
    .where(eq(fetchRuns.id, runId));
  return run;
}

/** The baseline of the last opening of each PR, by node id: the inbox badge counts from it. */
export async function readOpenStates(
  executor: Executor = getDb(),
): Promise<Map<string, Date>> {
  const rows = await executor
    .select({ nodeId: prOpenState.nodeId, openedAt: prOpenState.openedAt })
    .from(prOpenState);
  return new Map(rows.map((row) => [row.nodeId, row.openedAt]));
}
