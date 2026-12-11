import { desc, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Notifier } from "@/server/background/notifier";
import { getDb } from "@/server/db/client";
import { fetchRuns } from "@/server/db/schema";
import { GithubError } from "@/server/github";
import type {
  GithubClient,
  InboxPullRequests,
  PullRequestRecord,
  ReviewRecord,
} from "@/server/github";
import {
  runFetch,
  startFetch,
  type FetchDeps,
  type Trigger,
} from "@/server/inbox/fetch-run";
import { setRule, updateSettings } from "@/server/settings/store";

// The notification outcomes of contracts/background-service.md: at most one toast per run, only for
// scheduled and catch-up runs that end well, never on the first fetch, counts scope-filtered.

const db = getDb();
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

type Shown = { title: string; lines: string[]; url: string };

function stubNotifier(result: "shown" | "failed" = "shown") {
  const shown: Shown[] = [];
  const notifier: Notifier = {
    async show(title, lines, url) {
      shown.push({ title, lines, url });
      return result;
    },
  };
  return { notifier, shown };
}

function deps(
  prs: Partial<InboxPullRequests>,
  notifier: Notifier,
  over: Partial<FetchDeps> = {},
): FetchDeps {
  return {
    getClient: () => CLIENT,
    now: () => new Date("2026-12-10T06:00:00.000Z"),
    deadlineMs: 5_000,
    notifier,
    ops: {
      getViewer: async () => ({
        login: "octo-dev",
        scopes: ["repo", "read:org"],
        tokenKind: "classic",
      }),
      listAccessibleRepositories: async () => ({
        repositories: [
          { owner: "acme", name: "web", isPrivate: false, isArchived: false },
        ],
        ssoOrganizations: [],
      }),
      fetchInboxPullRequests: async () => ({
        mine: [],
        review: [],
        ssoOrganizations: [],
        capped: false,
        partial: [],
        ...prs,
      }),
    },
    ...over,
  };
}

let day = 0;
async function run(d: FetchDeps, trigger: Trigger = "scheduled") {
  day += 1;
  const scheduledFor =
    trigger === "manual" ? undefined : new Date(Date.UTC(2026, 11, day, 6));
  const started = await startFetch(trigger, scheduledFor, d);
  if (started.status !== "started")
    throw new Error(`not started: ${started.status}`);
  await runFetch(started.runId, d);
  const [row] = await db
    .select()
    .from(fetchRuns)
    .orderBy(desc(fetchRuns.id))
    .limit(1);
  return row;
}

beforeEach(async () => {
  day = 0;
  await db.execute(sql`delete from fetch_runs`);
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

describe("notification after a scheduled run", () => {
  it("skips the first good run: it is only a baseline", async () => {
    const { notifier, shown } = stubNotifier();
    const row = await run(deps({ review: [review(1)] }, notifier));
    expect(row.notification).toBe("skipped_baseline");
    expect(row.newCounts).toBeNull();
    expect(shown).toEqual([]);
  });

  it("sends one toast with counts only when something is new", async () => {
    const { notifier, shown } = stubNotifier();
    await run(deps({ review: [review(1)] }, notifier));
    const row = await run(
      deps(
        {
          review: [review(1), review(2)],
          mine: [record(3, { commentsCount: 2 })],
        },
        notifier,
      ),
    );
    expect(row.notification).toBe("sent");
    expect(row.newCounts).toEqual({
      reviewRequests: 1,
      newComments: 0,
      newReviews: 0,
    });
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({
      title: "GithubSanctum",
      lines: ["1 review request"],
    });
    expect(JSON.stringify(shown)).not.toMatch(/PR \d|octo-dev|feature/);
  });

  it("records failed when the toast could not be shown, and still sends only one", async () => {
    const { notifier, shown } = stubNotifier("failed");
    await run(deps({}, notifier));
    const row = await run(deps({ review: [review(5)] }, notifier));
    expect(row.notification).toBe("failed");
    expect(shown).toHaveLength(1);
  });

  it("skips when notifications are off", async () => {
    await updateSettings({ notifications: false });
    const { notifier, shown } = stubNotifier();
    await run(deps({}, notifier));
    const row = await run(deps({ review: [review(5)] }, notifier));
    expect(row.notification).toBe("skipped_off");
    expect(shown).toEqual([]);
  });

  it("skips when every count is zero", async () => {
    const { notifier, shown } = stubNotifier();
    await run(deps({ review: [review(1)] }, notifier));
    const row = await run(deps({ review: [review(1)] }, notifier));
    expect(row.notification).toBe("skipped_none");
    expect(shown).toEqual([]);
  });

  it("counts only what the repository scope shows", async () => {
    await setRule("hidden", "acme", "web", true);
    const { notifier, shown } = stubNotifier();
    await run(deps({}, notifier));
    const row = await run(deps({ review: [review(7)] }, notifier));
    expect(row.notification).toBe("skipped_none");
    expect(shown).toEqual([]);
  });

  it("also notifies after a catch-up run", async () => {
    const { notifier, shown } = stubNotifier();
    await run(deps({}, notifier), "catch_up");
    const row = await run(deps({ review: [review(5)] }, notifier), "catch_up");
    expect(row.notification).toBe("sent");
    expect(shown).toHaveLength(1);
  });
});

describe("no notification", () => {
  it("never for a manual run", async () => {
    const { notifier, shown } = stubNotifier();
    await run(deps({}, notifier), "manual");
    const row = await run(deps({ review: [review(5)] }, notifier), "manual");
    expect(row.notification).toBe("not_applicable");
    expect(shown).toEqual([]);
  });

  it("never for a failed run", async () => {
    const { notifier, shown } = stubNotifier();
    const failing = deps({}, notifier, {
      ops: {
        ...deps({}, notifier).ops,
        getViewer: async () => {
          throw new GithubError("network");
        },
      },
    });
    const row = await run(failing);
    expect(row.status).toBe("failed");
    expect(row.notification).toBe("not_applicable");
    expect(shown).toEqual([]);
  });
});
