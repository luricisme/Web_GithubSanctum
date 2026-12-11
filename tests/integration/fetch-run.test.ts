import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { fetchRuns, knownRepositories, pullRequests } from "@/server/db/schema";
import { GithubError } from "@/server/github";
import type {
  AccessibleRepository,
  GithubClient,
  InboxPullRequests,
  PullRequestRecord,
  ReviewRecord,
  Viewer,
} from "@/server/github";
import {
  recoverStaleRuns,
  runFetch,
  startFetch,
  type FetchDeps,
} from "@/server/inbox/fetch-run";
import { setRule, updateSettings } from "@/server/settings/store";

const db = getDb();
const NOW = new Date("2026-12-10T01:00:00.000Z");
const CLIENT = {} as GithubClient;

const record = (
  n: number,
  over: Partial<PullRequestRecord> = {},
): PullRequestRecord => ({
  nodeId: `PR_${n}`,
  owner: "acme",
  repo: "web",
  number: n,
  title: `PR ${n}`,
  url: `https://github.com/acme/web/pull/${n}`,
  authorLogin: "octo-dev",
  headRef: "feature",
  baseRef: "main",
  isDraft: false,
  ciState: "passing",
  reviewState: "pending",
  unresolvedThreads: 0,
  changedFiles: 1,
  additions: 2,
  deletions: 1,
  commentsCount: 0,
  reviewsCount: 0,
  updatedAt: new Date("2026-12-09T10:00:00Z"),
  ...over,
});
const review = (n: number, over: Partial<ReviewRecord> = {}): ReviewRecord => ({
  ...record(n),
  reviewReason: "requested",
  ...over,
});

type Data = {
  viewer?: Partial<Viewer>;
  repositories?: AccessibleRepository[];
  sso?: string[];
  prs?: Partial<InboxPullRequests>;
};

function deps(data: Data = {}, over: Partial<FetchDeps> = {}): FetchDeps {
  return {
    getClient: () => CLIENT,
    now: () => NOW,
    deadlineMs: 5_000,
    ops: {
      getViewer: async () => ({
        login: "octo-dev",
        scopes: ["repo", "read:org"],
        tokenKind: "classic",
        ...data.viewer,
      }),
      listAccessibleRepositories: async () => ({
        repositories: data.repositories ?? [
          { owner: "acme", name: "web", isPrivate: false, isArchived: false },
        ],
        ssoOrganizations: data.sso ?? [],
      }),
      fetchInboxPullRequests: async () => ({
        mine: [record(1)],
        review: [],
        ssoOrganizations: [],
        capped: false,
        partial: [],
        ...data.prs,
      }),
    },
    ...over,
  };
}

async function runOnce(
  d: FetchDeps,
  trigger: "manual" | "scheduled" = "manual",
) {
  const started = await startFetch(trigger, undefined, d);
  if (started.status !== "started")
    throw new Error(`not started: ${started.status}`);
  return runFetch(started.runId, d);
}

const titles = async () =>
  (
    await db
      .select({ title: pullRequests.title })
      .from(pullRequests)
      .orderBy(pullRequests.number)
  ).map((r) => r.title);

beforeEach(async () => {
  await db.execute(sql`delete from fetch_runs`); // cascades to pull_requests
  await db.execute(sql`delete from pull_requests`);
  await db.execute(sql`delete from known_repositories`);
  await db.execute(sql`delete from scope_rules`);
  await db.execute(sql`delete from settings`);
});

afterAll(async () => {
  await db.execute(sql`delete from fetch_runs`);
  await db.execute(sql`delete from known_repositories`);
  await db.execute(sql`delete from scope_rules`);
  await db.execute(sql`delete from settings`);
  await db.$client.end();
});

describe("a successful run", () => {
  it("replaces the pull requests and the repository list as a whole", async () => {
    await runOnce(deps({ prs: { mine: [record(1), record(2)] } }));
    expect(await titles()).toEqual(["PR 1", "PR 2"]);

    const second = deps(
      {
        prs: { mine: [record(3)], review: [review(9)] },
        repositories: [
          { owner: "n", name: "x", isPrivate: true, isArchived: false },
        ],
      },
      { now: () => new Date("2026-12-11T01:00:00Z") },
    );
    const outcome = await runOnce(second);
    expect(outcome.status).toBe("success");
    expect(await titles()).toEqual(["PR 3", "PR 9"]);
    const repos = await db.select().from(knownRepositories);
    expect(repos.map((r) => `${r.owner}/${r.name}`)).toEqual(["n/x"]);
    expect(repos[0].isPrivate).toBe(true);
  });

  it("writes every timestamp from the injected clock", async () => {
    await runOnce(deps());
    const [run] = await db.select().from(fetchRuns);
    expect(run.startedAt).toEqual(NOW);
    expect(run.finishedAt).toEqual(NOW);
    const [repo] = await db.select().from(knownRepositories);
    expect(repo.lastSeenAt).toEqual(NOW);
  });

  it("marks reviewed_changed rows and keeps the review reason", async () => {
    await runOnce(
      deps({
        prs: {
          mine: [],
          review: [review(5), review(6, { reviewReason: "reviewed_changed" })],
        },
      }),
    );
    const rows = await db
      .select({
        number: pullRequests.number,
        reason: pullRequests.reviewReason,
      })
      .from(pullRequests)
      .orderBy(pullRequests.number);
    expect(rows).toEqual([
      { number: 5, reason: "requested" },
      { number: 6, reason: "reviewed_changed" },
    ]);
  });
});

describe("a failed run", () => {
  it("keeps the previous rows and records only the code", async () => {
    await runOnce(deps({ prs: { mine: [record(1), record(2)] } }));
    const failing = deps(
      {},
      {
        ops: {
          ...deps().ops,
          getViewer: async () => {
            throw new GithubError("token_rejected");
          },
        },
      },
    );
    const outcome = await runOnce(failing);
    expect(outcome).toMatchObject({
      status: "failed",
      errorCode: "token_rejected",
    });
    expect(await titles()).toEqual(["PR 1", "PR 2"]);
    const runs = await db.select().from(fetchRuns).orderBy(fetchRuns.id);
    expect(runs.at(-1)).toMatchObject({
      status: "failed",
      errorCode: "token_rejected",
    });
    expect(JSON.stringify(runs.at(-1))).not.toMatch(/Bad credentials|http/i);
  });

  it("stores the retry time of a rate limit and refuses to start again before it", async () => {
    const retryAt = new Date(NOW.getTime() + 3600_000);
    const limited = deps(
      {},
      {
        ops: {
          ...deps().ops,
          fetchInboxPullRequests: async () => {
            throw new GithubError("rate_limited", retryAt);
          },
        },
      },
    );
    const outcome = await runOnce(limited);
    expect(outcome).toMatchObject({ errorCode: "rate_limited", retryAt });
    const again = await startFetch("manual", undefined, deps());
    expect(again).toEqual({ status: "rate_limited", retryAt });

    const later = deps({}, { now: () => new Date(retryAt.getTime() + 1000) });
    expect((await startFetch("manual", undefined, later)).status).toBe(
      "started",
    );
  });

  it("fails a fine-grained token and a missing scope without storing anything", async () => {
    expect(
      (
        await runOnce(
          deps({ viewer: { tokenKind: "fine_grained", scopes: [] } }),
        )
      ).errorCode,
    ).toBe("fine_grained_token");
    expect(
      (await runOnce(deps({ viewer: { scopes: ["repo"] } }))).errorCode,
    ).toBe("missing_scope");
    expect(await titles()).toEqual([]);
  });

  it("maps an unexpected error to unknown", async () => {
    const broken = deps(
      {},
      {
        ops: {
          ...deps().ops,
          listAccessibleRepositories: async () => {
            throw new Error("secret detail ghp_" + "a".repeat(36));
          },
        },
      },
    );
    const outcome = await runOnce(broken);
    expect(outcome.errorCode).toBe("unknown");
    const [run] = await db.select().from(fetchRuns);
    expect(JSON.stringify(run)).not.toContain("secret detail");
  });

  it("ends a run that never finishes, frees the running slot and allows another", async () => {
    const hanging = deps(
      {},
      {
        deadlineMs: 50,
        ops: {
          ...deps().ops,
          getViewer: () => new Promise<Viewer>(() => {}),
        },
      },
    );
    const outcome = await runOnce(hanging);
    expect(outcome).toMatchObject({ status: "failed", errorCode: "network" });
    const next = await startFetch("manual", undefined, deps());
    expect(next.status).toBe("started");
  });
});

describe("a partial run", () => {
  it("stores the data and the organisations left out", async () => {
    const outcome = await runOnce(
      deps({
        sso: ["1001"],
        prs: { partial: ["sso_required"], ssoOrganizations: ["1002"] },
      }),
    );
    expect(outcome).toMatchObject({
      status: "partial",
      errorCode: "sso_required",
    });
    expect(await titles()).toEqual(["PR 1"]);
    const [run] = await db.select().from(fetchRuns);
    expect(run.failures).toEqual({
      ssoOrganizations: ["1001", "1002"],
      notes: ["sso_required"],
    });
  });

  it("reports a result cap as partial", async () => {
    const outcome = await runOnce(
      deps({ prs: { capped: true, partial: ["result_cap"] } }),
    );
    expect(outcome).toMatchObject({
      status: "partial",
      errorCode: "result_cap",
    });
  });
});

describe("one run at a time", () => {
  it("lets exactly one of two simultaneous starts win", async () => {
    const d = deps();
    const results = await Promise.all([
      startFetch("manual", undefined, d),
      startFetch("manual", undefined, d),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      "already_running",
      "started",
    ]);
    const running = await db
      .select()
      .from(fetchRuns)
      .where(eq(fetchRuns.status, "running"));
    expect(running).toHaveLength(1);
  });

  it("answers not_connected without a row when there is no client", async () => {
    const result = await startFetch(
      "manual",
      undefined,
      deps({}, { getClient: () => null }),
    );
    expect(result).toEqual({ status: "not_connected" });
    expect(await db.select().from(fetchRuns)).toHaveLength(0);
  });

  it("attempts a scheduled instant only once", async () => {
    const instant = new Date("2026-12-10T06:00:00+07:00");
    const first = await startFetch("scheduled", instant, deps());
    expect(first.status).toBe("started");
    if (first.status === "started") await runFetch(first.runId, deps());
    expect((await startFetch("scheduled", instant, deps())).status).toBe(
      "already_attempted",
    );
  });
});

describe("recoverStaleRuns and cleanup", () => {
  it("fails a running row older than ten minutes and leaves a fresh one", async () => {
    await db.insert(fetchRuns).values([
      {
        trigger: "manual",
        startedAt: new Date(NOW.getTime() - 11 * 60_000),
        status: "running",
      },
    ]);
    expect(await recoverStaleRuns(NOW)).toBe(1);
    const [run] = await db.select().from(fetchRuns);
    expect(run).toMatchObject({ status: "failed", errorCode: "unknown" });

    await db.insert(fetchRuns).values({
      trigger: "manual",
      startedAt: new Date(NOW.getTime() - 2 * 60_000),
      status: "running",
    });
    expect(await recoverStaleRuns(NOW)).toBe(0);
  });

  it("deletes runs older than 90 days after a success", async () => {
    await db.insert(fetchRuns).values({
      trigger: "manual",
      startedAt: new Date(NOW.getTime() - 100 * 86_400_000),
      status: "failed",
      errorCode: "network",
      finishedAt: NOW,
    });
    await runOnce(deps());
    const runs = await db.select().from(fetchRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe("success");
  });
});

describe("new items for the notification", () => {
  it("has no counts on the first good run, then counts what is new in scope", async () => {
    const first = await runOnce(
      deps({ prs: { mine: [record(1, { commentsCount: 1 })] } }),
    );
    expect(first.newCounts).toBeNull();

    await setRule("hidden", "hiddenorg", "", true);
    const second = await runOnce(
      deps({
        prs: {
          mine: [record(1, { commentsCount: 4, reviewsCount: 1 })],
          review: [
            review(7),
            review(8, { owner: "hiddenorg", repo: "x" }),
            review(9, { reviewReason: "reviewed_changed" }),
          ],
        },
      }),
    );
    expect(second.newCounts).toEqual({
      reviewRequests: 1, // PR 7; PR 8 is in a hidden repository; PR 9 was not requested
      newComments: 3,
      newReviews: 1,
    });
    const [last] = await db
      .select()
      .from(fetchRuns)
      .orderBy(sql`id desc`)
      .limit(1);
    expect(last.newCounts).toEqual(second.newCounts);
  });

  it("does not count a request in a repository outside Only selected", async () => {
    await runOnce(deps());
    await updateSettings({ repoScope: "only_selected" });
    await setRule("selected", "acme", "web", true);
    const outcome = await runOnce(
      deps({
        prs: {
          review: [review(7), review(8, { owner: "other", repo: "y" })],
        },
      }),
    );
    expect(outcome.newCounts?.reviewRequests).toBe(1);
  });
});
