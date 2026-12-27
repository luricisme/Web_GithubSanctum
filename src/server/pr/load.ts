import { and, eq, sql } from "drizzle-orm";
import type { ErrorCode } from "@/lib/inbox/messages";
import type { PrRef } from "@/lib/pr/address";
import {
  EMPTY_MARKS,
  prDetailSchema,
  type PrDetail,
  type PrPageResult,
} from "@/lib/pr/schema";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { pullRequests } from "@/server/db/schema";
import {
  fetchPrDetail,
  getConfiguredClient,
  GithubError,
  type GithubClient,
  type PrDetailResult,
} from "@/server/github";
import { logSafe } from "@/server/log";
import { cleanupEndedPr } from "@/server/resolve/lifecycle";
import { deleteForRef, readCache, writeCache, type Db } from "./cache";
import { closeDraftForRef } from "@/server/review/lifecycle";
import { pruneDone, pruneViewed, readMarks, readMarksSince } from "./marks";

// What the PR page is built from (contracts/pr-detail-data-and-states.md, "Loader"). The loader
// reads; the only writes are the stored copy, the pruning of marks that no longer apply and the
// cleanup of a PR found merged or closed. It never writes the open baseline: that is `recordOpen`.

export type LoadDeps = {
  getClient: () => GithubClient | null;
  fetchPrDetail: (client: GithubClient, ref: PrRef) => Promise<PrDetailResult>;
  now: () => Date;
  getDb: () => Db;
};

export function defaultLoadDeps(): LoadDeps {
  return {
    getClient: getConfiguredClient,
    fetchPrDetail,
    now: clockNow,
    getDb,
  };
}

/** The inbox row of a PR: what the header shows before the live load arrives. */
export type StoredPr = {
  nodeId: string;
  list: "mine" | "review";
  owner: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  authorLogin: string;
  headRef: string;
  baseRef: string;
  isDraft: boolean;
  ciState: string;
  reviewState: string;
};

/** The stored row for an address, matched without regard to case; null when there is none. */
export async function readStoredPr(
  ref: PrRef,
  deps: LoadDeps = defaultLoadDeps(),
): Promise<StoredPr | null> {
  try {
    const [row] = await deps
      .getDb()
      .select()
      .from(pullRequests)
      .where(
        and(
          sql`lower(${pullRequests.owner}) = lower(${ref.owner})`,
          sql`lower(${pullRequests.repo}) = lower(${ref.repo})`,
          eq(pullRequests.number, ref.number),
        ),
      )
      .limit(1);
    if (!row) return null;
    return { ...row, list: row.list === "review" ? "review" : "mine" };
  } catch (error) {
    logSafe("the stored pull request could not be read", error);
    return null;
  }
}

// Failures after which the last stored copy may still be shown. A rejected token or an
// authorisation problem never shows one, and neither does "cannot be found".
const SHOWS_STORED_COPY: ReadonlySet<ErrorCode> = new Set([
  "network",
  "rate_limited",
  "github_unavailable",
  "unknown",
]);

function failureOf(error: unknown): {
  code: ErrorCode;
  retryAt: string | null;
} {
  if (error instanceof GithubError) {
    return { code: error.code, retryAt: error.retryAt?.toISOString() ?? null };
  }
  return { code: "unknown", retryAt: null };
}

/** The general items a done mark can sit on: comments and review summaries. */
const generalIds = (detail: PrDetail) =>
  detail.timeline
    .filter((entry) => entry.kind !== "commit")
    .map((entry) => entry.id);

export async function loadPrPage(
  ref: PrRef,
  deps: LoadDeps = defaultLoadDeps(),
): Promise<PrPageResult> {
  let db: Db | null = null;
  try {
    db = deps.getDb();
  } catch (error) {
    logSafe("the database is not available for the PR page", error);
  }
  const stored = db
    ? await readStoredPr(ref, { ...deps, getDb: () => db! })
    : null;

  const client = deps.getClient();
  if (!client) return { result: "error", code: "not_connected", retryAt: null };

  let live: PrDetailResult;
  try {
    live = await deps.fetchPrDetail(client, ref);
  } catch (error) {
    const { code, retryAt } = failureOf(error);
    logSafe("the pull request could not be loaded", code);
    if (db && SHOWS_STORED_COPY.has(code)) {
      try {
        const cached = await readCache(db, ref);
        if (cached) {
          return {
            result: "ready_stored",
            detail: cached.detail,
            list: stored?.list ?? null,
            marks: await readMarks(db, cached.detail.nodeId),
            marksSince:
              (await readMarksSince(db, cached.detail.nodeId))?.toISOString() ??
              null,
            reason: code,
            retryAt,
          };
        }
      } catch (readError) {
        logSafe("the stored copy could not be read", readError);
      }
    }
    return { result: "error", code, retryAt };
  }

  if (live.kind === "ended") {
    if (db) {
      try {
        // Unsent draft comments are kept read-only for a while (feature 007, research R11).
        await closeDraftForRef(ref, deps.now(), db);
      } catch (error) {
        logSafe("the draft of an ended pull request was not closed", error);
      }
      try {
        // Feature 009: the proposals, replies and the clean worktree of an ended PR go with the rest.
        await cleanupEndedPr(db, ref);
      } catch (error) {
        logSafe(
          "the resolve data of an ended pull request was not deleted",
          error,
        );
      }
      try {
        await deleteForRef(db, ref);
      } catch (error) {
        logSafe(
          "the stored data of an ended pull request was not deleted",
          error,
        );
      }
    }
    return { result: "not_tracked", state: live.state, url: live.url };
  }

  const parsed = prDetailSchema.safeParse({
    ...live.detail,
    loadedAt: deps.now().toISOString(),
  });
  if (!parsed.success) {
    logSafe("the pull request did not pass validation", "unknown");
    return { result: "error", code: "unknown", retryAt: null };
  }
  const detail = parsed.data;

  if (db && stored) {
    try {
      await writeCache(db, detail);
      await pruneViewed(
        db,
        detail.nodeId,
        detail.files.map((file) => ({ path: file.path, sha: file.sha })),
      );
      await pruneDone(db, detail.nodeId, generalIds(detail));
      return {
        result: "ready",
        detail,
        tracked: true,
        list: stored.list,
        marks: await readMarks(db, detail.nodeId),
        marksSince:
          (
            await readMarksSince(db, detail.nodeId, new Date(detail.loadedAt))
          )?.toISOString() ?? null,
        partial: live.partial,
      };
    } catch (error) {
      logSafe("the pull request could not be stored", error);
    }
  }

  return {
    result: "ready",
    detail,
    tracked: false,
    list: null,
    marks: EMPTY_MARKS,
    marksSince: null,
    partial: live.partial,
  };
}
