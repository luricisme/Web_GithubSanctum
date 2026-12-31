import { and, eq, lt, sql } from "drizzle-orm";
import { isShown } from "@/lib/settings/scope";
import type { ErrorCode } from "@/lib/inbox/messages";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { fetchRuns } from "@/server/db/schema";
import {
  fetchInboxPullRequests,
  getConfiguredClient,
  getViewer,
  GithubError,
  listAccessibleRepositories,
  type GithubClient,
} from "@/server/github";
import { logSafe } from "@/server/log";
import { cleanupEndedWorktrees } from "@/server/resolve/lifecycle";
import {
  clearOldRunIssues,
  purgeClosedDrafts,
  reconcileDrafts,
} from "@/server/review/lifecycle";
import { getNotifier, notifyCounts, type Notifier } from "@/server/notifier";
import { getSettings, listRules } from "@/server/settings/store";
import { computeNewItems, sumNewItems, type NewCounts } from "./diff";
import {
  hasEarlierGoodRun,
  readLatestRuns,
  readSnapshots,
  replaceInbox,
  toSnapshots,
} from "@/server/db/inbox-store";

// The fetch pipeline (contracts/github-operations.md, data-model.md): read-only toward GitHub,
// one run at a time, the stored lists replaced as a whole, and only a failure code ever recorded.

export type Trigger = "scheduled" | "catch_up" | "manual";

export type FetchOps = {
  getViewer: typeof getViewer;
  listAccessibleRepositories: typeof listAccessibleRepositories;
  fetchInboxPullRequests: typeof fetchInboxPullRequests;
};

export type FetchDeps = {
  getClient: () => GithubClient | null;
  ops: FetchOps;
  now: () => Date;
  /** The whole run is cut off after this long, so a hung fetch cannot keep the `running` slot. */
  deadlineMs: number;
  /** Shows the toast after a scheduled or catch-up run; the Windows notifier unless replaced. */
  notifier?: Notifier;
};

const REQUIRED_SCOPES = ["repo", "read:org"];
const STALE_RUN_MS = 10 * 60 * 1000;
const KEEP_RUNS_MS = 90 * 24 * 60 * 60 * 1000;
const DEFAULT_DEADLINE_MS = 5 * 60 * 1000;

export function defaultDeps(): FetchDeps {
  return {
    getClient: getConfiguredClient,
    ops: { getViewer, listAccessibleRepositories, fetchInboxPullRequests },
    now: clockNow,
    deadlineMs: DEFAULT_DEADLINE_MS,
  };
}

export type StartResult =
  | { status: "started"; runId: number }
  | { status: "already_running" }
  | { status: "already_attempted" }
  | { status: "not_connected" }
  | { status: "rate_limited"; retryAt: Date };

type PgFailure = { code?: string; constraint_name?: string; cause?: unknown };

function constraintOf(error: unknown): string | undefined {
  const failure = (error ?? {}) as PgFailure;
  const cause = (failure.cause ?? failure) as PgFailure;
  return cause.code === "23505" ? cause.constraint_name : undefined;
}

/**
 * Starts a run: inserts the `running` row. The unique index on running rows decides who wins, so
 * two simultaneous starts leave exactly one. Nothing is inserted without a token, or while an
 * earlier rate limit has not expired.
 */
export async function startFetch(
  trigger: Trigger,
  scheduledFor?: Date,
  deps: FetchDeps = defaultDeps(),
): Promise<StartResult> {
  if (!deps.getClient()) return { status: "not_connected" };
  const db = getDb();
  const at = deps.now();

  const [latest] = await readLatestRuns(1, db);
  if (
    latest?.errorCode === "rate_limited" &&
    latest.retryAt &&
    latest.retryAt.getTime() > at.getTime()
  ) {
    return { status: "rate_limited", retryAt: latest.retryAt };
  }

  try {
    const [row] = await db
      .insert(fetchRuns)
      .values({
        trigger,
        scheduledFor: scheduledFor ?? null,
        startedAt: at,
        status: "running",
      })
      .returning({ id: fetchRuns.id });
    return { status: "started", runId: row.id };
  } catch (error) {
    const constraint = constraintOf(error);
    if (constraint === "fetch_runs_one_running") {
      return { status: "already_running" };
    }
    if (constraint === "fetch_runs_scheduled_for_unique") {
      return { status: "already_attempted" };
    }
    throw error;
  }
}

class RunNotActive extends Error {}

async function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new GithubError("network")), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export type RunOutcome = {
  status: "success" | "partial" | "failed";
  errorCode: ErrorCode | null;
  retryAt: Date | null;
  /** Scope-filtered counts of what is new; null without an earlier good run (no baseline). */
  newCounts: NewCounts | null;
};

function failureOf(error: unknown): {
  code: ErrorCode;
  retryAt: Date | null;
} {
  if (error instanceof GithubError) {
    return { code: error.code, retryAt: error.retryAt ?? null };
  }
  return { code: "unknown", retryAt: null };
}

async function finishRun(
  runId: number,
  at: Date,
  patch: Partial<typeof fetchRuns.$inferInsert>,
): Promise<void> {
  await getDb()
    .update(fetchRuns)
    .set({ finishedAt: at, ...patch })
    .where(and(eq(fetchRuns.id, runId), eq(fetchRuns.status, "running")));
}

async function fetchAndStore(
  runId: number,
  deps: FetchDeps,
): Promise<RunOutcome> {
  const client = deps.getClient();
  if (!client) throw new GithubError("token_rejected");

  const viewer = await deps.ops.getViewer(client);
  if (viewer.tokenKind === "fine_grained") {
    return failed("fine_grained_token");
  }
  if (REQUIRED_SCOPES.some((scope) => !viewer.scopes.includes(scope))) {
    return failed("missing_scope");
  }

  const repositories = await deps.ops.listAccessibleRepositories(client);
  const prs = await deps.ops.fetchInboxPullRequests(client, viewer.login);

  const sso = [
    ...new Set([...repositories.ssoOrganizations, ...prs.ssoOrganizations]),
  ];
  const notes = [...new Set(prs.partial)];
  const isPartial = sso.length > 0 || notes.length > 0;
  const errorCode: ErrorCode | null = isPartial
    ? sso.length > 0
      ? "sso_required"
      : (notes[0] ?? "partial")
    : null;

  const { settings } = await getSettings();
  const rules = await listRules();
  const at = deps.now();
  const db = getDb();

  const outcome: RunOutcome = await db.transaction(async (tx) => {
    // The run must still be ours: a deadline may already have failed it.
    const [locked] = await tx
      .select({ status: fetchRuns.status })
      .from(fetchRuns)
      .where(eq(fetchRuns.id, runId))
      .for("update");
    if (!locked || locked.status !== "running") throw new RunNotActive();

    const previous = await readSnapshots(tx);
    const baseline = await hasEarlierGoodRun(tx, runId);
    await replaceInbox(tx, {
      runId,
      mine: prs.mine,
      review: prs.review,
      repositories: repositories.repositories,
      now: at,
      complete: !isPartial,
    });
    const newCounts = baseline
      ? sumNewItems(
          computeNewItems(previous, toSnapshots(prs.mine, prs.review)),
          (owner, repo) => isShown(settings, rules, owner, repo),
        )
      : null;

    const status = isPartial ? "partial" : "success";
    await tx
      .update(fetchRuns)
      .set({
        status,
        finishedAt: at,
        errorCode,
        retryAt: null,
        failures: { ssoOrganizations: sso, notes },
        newCounts,
      })
      .where(eq(fetchRuns.id, runId));
    await tx
      .delete(fetchRuns)
      .where(
        and(
          lt(fetchRuns.startedAt, new Date(at.getTime() - KEEP_RUNS_MS)),
          sql`${fetchRuns.status} <> 'running'`,
        ),
      );
    return { status, errorCode, retryAt: null, newCounts };
  });

  // Feature 007: drafts of PRs that ended since the last fetch, and the old read-only ones. Both are
  // best effort and never fail the fetch.
  await reconcileDrafts(client, at);
  await purgeClosedDrafts(at).catch((error) =>
    logSafe("old drafts of closed pull requests were not purged", error),
  );
  await cleanupEndedWorktrees(client, db);
  await clearOldRunIssues(at).catch((error) =>
    logSafe("the issue copies of old review runs were not cleared", error),
  );
  return outcome;

  function failed(code: ErrorCode): RunOutcome {
    return {
      status: "failed",
      errorCode: code,
      retryAt: null,
      newCounts: null,
    };
  }
}

export type NotificationOutcome =
  | "not_applicable"
  | "skipped_baseline"
  | "skipped_off"
  | "skipped_none"
  | "sent"
  | "failed";

/**
 * The one notification of a scheduled or catch-up run that ended `success` or `partial`
 * (contracts/background-service.md). Manual runs and failed runs never notify. Never throws.
 */
async function notifyAfterRun(
  runId: number,
  outcome: RunOutcome,
  deps: FetchDeps,
): Promise<NotificationOutcome> {
  if (outcome.status === "failed") return "not_applicable";
  let result: NotificationOutcome = "not_applicable";
  try {
    const [run] = await getDb()
      .select({ trigger: fetchRuns.trigger })
      .from(fetchRuns)
      .where(eq(fetchRuns.id, runId));
    if (!run || run.trigger === "manual") return "not_applicable";

    const { settings } = await getSettings();
    const counts = outcome.newCounts;
    if (!counts) result = "skipped_baseline";
    else if (!settings.notifications) result = "skipped_off";
    else if (
      counts.reviewRequests + counts.newComments + counts.newReviews ===
      0
    ) {
      result = "skipped_none";
    } else {
      const shown = await notifyCounts(counts, deps.notifier ?? getNotifier());
      result = shown === "shown" ? "sent" : "failed";
    }
    await getDb()
      .update(fetchRuns)
      .set({ notification: result })
      .where(eq(fetchRuns.id, runId));
  } catch (error) {
    logSafe("could not record the notification", error);
  }
  return result;
}

/**
 * Runs a started fetch to its end and records the result. Never throws: a failure becomes the
 * run's `failed` status with one code and, for a rate limit, the time to retry.
 */
export async function runFetch(
  runId: number,
  deps: FetchDeps = defaultDeps(),
): Promise<RunOutcome> {
  let outcome: RunOutcome;
  try {
    outcome = await withDeadline(fetchAndStore(runId, deps), deps.deadlineMs);
  } catch (error) {
    if (error instanceof RunNotActive) {
      return {
        status: "failed",
        errorCode: "unknown",
        retryAt: null,
        newCounts: null,
      };
    }
    const { code, retryAt } = failureOf(error);
    logSafe("fetch failed", code);
    outcome = { status: "failed", errorCode: code, retryAt, newCounts: null };
  }
  if (outcome.status === "failed") {
    try {
      await finishRun(runId, deps.now(), {
        status: "failed",
        errorCode: outcome.errorCode,
        retryAt: outcome.retryAt,
      });
    } catch (error) {
      logSafe("could not record a failed fetch", error);
    }
  } else {
    await notifyAfterRun(runId, outcome, deps);
  }
  return outcome;
}

/**
 * Starts a manual fetch and lets it run in the background of this process (the process outlives
 * the request). Used by the Refresh action.
 */
export async function startRefresh(
  deps: FetchDeps = defaultDeps(),
): Promise<StartResult> {
  const result = await startFetch("manual", undefined, deps);
  if (result.status === "started") void runFetch(result.runId, deps);
  return result;
}

/** A `running` row older than ten minutes belongs to a process that died; fail it. */
export async function recoverStaleRuns(at: Date = clockNow()): Promise<number> {
  const rows = await getDb()
    .update(fetchRuns)
    .set({ status: "failed", errorCode: "unknown", finishedAt: at })
    .where(
      and(
        eq(fetchRuns.status, "running"),
        lt(fetchRuns.startedAt, new Date(at.getTime() - STALE_RUN_MS)),
      ),
    )
    .returning({ id: fetchRuns.id });
  return rows.length;
}
