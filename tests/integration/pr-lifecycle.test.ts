import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import {
  prDetailCache,
  prDoneItems,
  prOpenState,
  prViewedFiles,
  pullRequests,
} from "@/server/db/schema";
import { GithubError, type GithubClient } from "@/server/github";
import type { InboxPullRequests, PullRequestRecord } from "@/server/github";
import { runFetch, startFetch, type FetchDeps } from "@/server/inbox/fetch-run";
import { replaceInbox } from "@/server/db/inbox-store";
import { writeCache } from "@/server/pr/cache";
import { loadPrPage } from "@/server/pr/load";
import { prDetailSchema } from "@/lib/pr/schema";
import { sampleDetail } from "../support/pr-detail-sample";

// Rule P1 of specs/004-pr-detail-readonly/data-model.md: the four local tables lose the rows of a
// PR that left the inbox, only when a fetch run is complete, and in the run's own transaction.

const db = getDb();
const NOW = new Date("2026-12-12T01:00:00.000Z");
const CLIENT = {} as GithubClient;

const record = (n: number): PullRequestRecord => ({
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
});

function deps(
  prs: Partial<InboxPullRequests> = {},
  fail?: GithubError,
): FetchDeps {
  return {
    getClient: () => CLIENT,
    now: () => NOW,
    deadlineMs: 5_000,
    ops: {
      getViewer: async () => ({
        login: "octo-dev",
        scopes: ["repo", "read:org"],
        tokenKind: "classic",
      }),
      listAccessibleRepositories: async () => ({
        repositories: [],
        ssoOrganizations: [],
      }),
      fetchInboxPullRequests: async () => {
        if (fail) throw fail;
        return {
          mine: [record(1)],
          review: [],
          ssoOrganizations: [],
          capped: false,
          partial: [],
          ...prs,
        };
      },
    },
  };
}

async function runOnce(d: FetchDeps) {
  const started = await startFetch("manual", undefined, d);
  if (started.status !== "started") throw new Error(started.status);
  return runFetch(started.runId, d);
}

const counts = async () => ({
  cache: (await db.select().from(prDetailCache)).length,
  open: (await db.select().from(prOpenState)).length,
  viewed: (await db.select().from(prViewedFiles)).length,
  done: (await db.select().from(prDoneItems)).length,
});

// Local state for PR_1 (stays in the lists) and PR_2 (leaves them).
async function seedState() {
  for (const nodeId of ["PR_1", "PR_2"]) {
    await writeCache(
      db,
      prDetailSchema.parse({
        ...sampleDetail({ nodeId }),
        loadedAt: NOW.toISOString(),
      }),
    );
    await db.insert(prOpenState).values({ nodeId, openedAt: NOW });
    await db
      .insert(prViewedFiles)
      .values({ nodeId, path: "a.ts", contentSha: "s", viewedAt: NOW });
    await db
      .insert(prDoneItems)
      .values({ nodeId, itemId: "IC_1", doneAt: NOW });
  }
}

beforeEach(async () => {
  await db.execute(
    sql`truncate pr_detail_cache, pr_open_state, pr_viewed_files, pr_done_items, pull_requests, fetch_runs restart identity cascade`,
  );
});

afterAll(async () => {
  await db.execute(
    sql`truncate pr_detail_cache, pr_open_state, pr_viewed_files, pr_done_items, pull_requests, fetch_runs restart identity cascade`,
  );
  await db.$client.end();
});

describe("a fetch run", () => {
  it("that succeeds deletes the rows of every PR that left the lists and keeps the others", async () => {
    await seedState();
    await runOnce(deps({ mine: [record(1)] }));
    expect(await counts()).toEqual({ cache: 1, open: 1, viewed: 1, done: 1 });
    const [kept] = await db.select().from(prOpenState);
    expect(kept.nodeId).toBe("PR_1");
  });

  it("that is partial deletes nothing", async () => {
    await seedState();
    await runOnce(
      deps({
        mine: [record(1)],
        partial: ["sso_required"],
        ssoOrganizations: ["1002"],
      }),
    );
    expect(await counts()).toEqual({ cache: 2, open: 2, viewed: 2, done: 2 });
  });

  it("that fails changes nothing", async () => {
    await seedState();
    const outcome = await runOnce(deps({}, new GithubError("network")));
    expect(outcome.status).toBe("failed");
    expect(await counts()).toEqual({ cache: 2, open: 2, viewed: 2, done: 2 });
  });

  it("that errors inside its transaction leaves the old data intact", async () => {
    await seedState();
    const [run] = await db.execute(
      sql`insert into fetch_runs (trigger, started_at, status) values ('manual', now(), 'running') returning id`,
    );
    await expect(
      db.transaction(async (tx) => {
        await replaceInbox(tx, {
          runId: Number(run.id),
          mine: [record(1)],
          review: [],
          repositories: null,
          now: NOW,
          complete: true,
        });
        throw new Error("forced");
      }),
    ).rejects.toThrow("forced");
    expect(await counts()).toEqual({ cache: 2, open: 2, viewed: 2, done: 2 });
  });
});

describe("a PR that left or came back", () => {
  it("is purged at once when a live load finds it merged", async () => {
    await runOnce(deps({ mine: [record(1)] }));
    await db.insert(prOpenState).values({ nodeId: "PR_1", openedAt: NOW });
    const ref = { owner: "acme", repo: "web", number: 1 };
    const result = await loadPrPage(ref, {
      getClient: () => CLIENT,
      fetchPrDetail: vi.fn(async () => ({
        kind: "ended" as const,
        state: "merged" as const,
        url: null,
      })),
      now: () => NOW,
      getDb: () => db,
    });
    expect(result.result).toBe("not_tracked");
    expect(await counts()).toEqual({ cache: 0, open: 0, viewed: 0, done: 0 });
  });

  it("starts again as never opened when it returns to the lists", async () => {
    await seedState();
    await runOnce(deps({ mine: [record(1)] }));
    expect((await db.select().from(prOpenState)).map((r) => r.nodeId)).toEqual([
      "PR_1",
    ]);
    await runOnce(deps({ mine: [record(1), record(2)] }));
    expect(
      (await db.select().from(prOpenState)).map((row) => row.nodeId),
    ).not.toContain("PR_2");
    expect(await db.select().from(pullRequests)).toHaveLength(2);
  });
});
