import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import {
  prDetailCache,
  prDoneItems,
  prOpenState,
  prViewedFiles,
} from "@/server/db/schema";
import {
  GithubError,
  type GithubClient,
  type PrDetailResult,
} from "@/server/github";
import { loadPrPage, type LoadDeps } from "@/server/pr/load";
import {
  PATCH_A,
  SAMPLE_NODE_ID,
  SAMPLE_REF,
  sampleDetail,
} from "../support/pr-detail-sample";

// The loader table of specs/004-pr-detail-readonly/contracts/pr-detail-data-and-states.md, row by
// row, against the real database.

const db = getDb();
const NOW = new Date("2026-12-11T08:00:00.000Z");
const TOKEN_LIKE = `ghp_${"A".repeat(36)}`;

afterAll(async () => {
  await db.$client.end();
});

async function clean() {
  await db.execute(
    sql`truncate pr_detail_cache, pr_open_state, pr_viewed_files, pr_done_items, pull_requests, fetch_runs restart identity cascade`,
  );
}

beforeEach(clean);

async function storeRow(list: "mine" | "review" = "mine") {
  const [run] = await db.execute(
    sql`insert into fetch_runs (trigger, started_at, status) values ('manual', now(), 'success') returning id`,
  );
  await db.execute(
    sql`insert into pull_requests
        (list, node_id, owner, repo, number, title, url, author_login, head_ref, base_ref,
         is_draft, ci_state, review_state, updated_at, run_id)
        values (${list}, ${SAMPLE_NODE_ID}, 'Lumen-Works', 'Billing-API', 482, 't',
                'https://github.com/lumen-works/billing-api/pull/482', 'alex-rivera', 'h', 'b',
                false, 'none', 'pending', now(), ${run.id})`,
  );
}

function deps(
  fetchPrDetail: () => Promise<PrDetailResult>,
  over: Partial<LoadDeps> = {},
): LoadDeps {
  return {
    getClient: () => ({}) as GithubClient,
    fetchPrDetail: vi.fn(fetchPrDetail),
    now: () => NOW,
    getDb: () => db,
    ...over,
  };
}

const open =
  (detail = sampleDetail(), partial: never[] = []) =>
  async (): Promise<PrDetailResult> => ({ kind: "open", detail, partial });

const rows = async (table: string) =>
  (await db.execute(sql.raw(`select * from ${table}`))) as unknown as Record<
    string,
    unknown
  >[];

describe("a live load", () => {
  it("of an open PR in my lists stores the copy and returns it as tracked", async () => {
    await storeRow("review");
    const result = await loadPrPage(SAMPLE_REF, deps(open()));
    expect(result.result).toBe("ready");
    if (result.result !== "ready") return;
    expect(result.tracked).toBe(true);
    expect(result.list).toBe("review");
    expect(result.detail.loadedAt).toBe(NOW.toISOString());
    expect(result.marks).toEqual({ viewed: {}, done: {} });
    expect(result.marksSince).toBeNull();

    const cached = await db.select().from(prDetailCache);
    expect(cached).toHaveLength(1);
    expect(cached[0]).toMatchObject({
      nodeId: SAMPLE_NODE_ID,
      number: 482,
      patchesStored: true,
    });
  });

  it("of an open PR that is not in my lists is shown live and nothing is written", async () => {
    const result = await loadPrPage(SAMPLE_REF, deps(open()));
    expect(result).toMatchObject({
      result: "ready",
      tracked: false,
      list: null,
    });
    for (const table of [
      "pr_detail_cache",
      "pr_open_state",
      "pr_viewed_files",
      "pr_done_items",
    ]) {
      expect(await rows(table)).toHaveLength(0);
    }
  });

  it("never writes the open baseline: a render is not an opening", async () => {
    await storeRow();
    await loadPrPage(SAMPLE_REF, deps(open()));
    await loadPrPage(SAMPLE_REF, deps(open()));
    expect(await db.select().from(prOpenState)).toHaveLength(0);
  });

  it("returns the marks and the marks-since time that are stored", async () => {
    await storeRow();
    await db.insert(prViewedFiles).values({
      nodeId: SAMPLE_NODE_ID,
      path: "src/a.ts",
      contentSha: "sha-a-1",
      viewedAt: NOW,
    });
    await db.insert(prDoneItems).values({
      nodeId: SAMPLE_NODE_ID,
      itemId: "IC_1",
      doneAt: NOW,
    });
    await db.insert(prOpenState).values({
      nodeId: SAMPLE_NODE_ID,
      openedAt: new Date("2026-12-10T00:00:00Z"),
      marksSince: new Date("2026-12-09T00:00:00Z"),
    });
    const result = await loadPrPage(SAMPLE_REF, deps(open()));
    if (result.result !== "ready") throw new Error("expected ready");
    expect(result.marks).toEqual({
      viewed: { "src/a.ts": true },
      done: { IC_1: true },
    });
    // More than 30 minutes after the last opening: a new visit, so the old baseline is the
    // time the markers count from, on this very load.
    expect(result.marksSince).toBe("2026-12-10T00:00:00.000Z");
  });

  it("keeps marksSince inside a visit, and has none on a first visit", async () => {
    await storeRow();
    expect(
      ((await loadPrPage(SAMPLE_REF, deps(open()))) as { marksSince: unknown })
        .marksSince,
    ).toBeNull();

    await db.insert(prOpenState).values({
      nodeId: SAMPLE_NODE_ID,
      openedAt: new Date(NOW.getTime() - 10 * 60_000),
      marksSince: new Date("2026-12-09T00:00:00Z"),
    });
    const result = await loadPrPage(SAMPLE_REF, deps(open()));
    if (result.result !== "ready") throw new Error("expected ready");
    expect(result.marksSince).toBe("2026-12-09T00:00:00.000Z");
  });

  it("reports a partial result from GitHub", async () => {
    await storeRow();
    const result = await loadPrPage(
      SAMPLE_REF,
      deps(async () => ({
        kind: "open",
        detail: sampleDetail(),
        partial: ["sso_required"],
      })),
    );
    if (result.result !== "ready") throw new Error("expected ready");
    expect(result.partial).toEqual(["sso_required"]);
  });

  it("refuses a detail that holds a token-shaped string and stores nothing", async () => {
    await storeRow();
    const result = await loadPrPage(
      SAMPLE_REF,
      deps(open(sampleDetail({ body: `see ${TOKEN_LIKE}` }))),
    );
    expect(result).toMatchObject({ result: "error", code: "unknown" });
    expect(await db.select().from(prDetailCache)).toHaveLength(0);
  });
});

describe("a merged or closed PR", () => {
  it("deletes everything stored for it and gives not_tracked", async () => {
    await storeRow();
    await loadPrPage(SAMPLE_REF, deps(open()));
    await db.insert(prViewedFiles).values({
      nodeId: SAMPLE_NODE_ID,
      path: "src/a.ts",
      contentSha: "x",
      viewedAt: NOW,
    });
    await db
      .insert(prDoneItems)
      .values({ nodeId: SAMPLE_NODE_ID, itemId: "IC_1", doneAt: NOW });
    await db
      .insert(prOpenState)
      .values({ nodeId: SAMPLE_NODE_ID, openedAt: NOW });

    const result = await loadPrPage(
      SAMPLE_REF,
      deps(async () => ({
        kind: "ended",
        state: "merged",
        url: "https://github.com/lumen-works/billing-api/pull/482",
      })),
    );
    expect(result).toEqual({
      result: "not_tracked",
      state: "merged",
      url: "https://github.com/lumen-works/billing-api/pull/482",
    });
    for (const table of [
      "pr_detail_cache",
      "pr_open_state",
      "pr_viewed_files",
      "pr_done_items",
    ]) {
      expect(await rows(table)).toHaveLength(0);
    }
  });

  it("is also not_tracked when nothing was stored", async () => {
    const result = await loadPrPage(
      SAMPLE_REF,
      deps(async () => ({ kind: "ended", state: "closed", url: null })),
    );
    expect(result).toEqual({
      result: "not_tracked",
      state: "closed",
      url: null,
    });
  });
});

describe("failures", () => {
  const failing = (
    code: ConstructorParameters<typeof GithubError>[0],
    retryAt?: Date,
  ) =>
    deps(async () => {
      throw new GithubError(code, retryAt);
    });

  it("pr_not_found is an error and leaves the stored rows for the next fetch", async () => {
    await storeRow();
    await loadPrPage(SAMPLE_REF, deps(open()));
    const result = await loadPrPage(SAMPLE_REF, failing("pr_not_found"));
    expect(result).toEqual({
      result: "error",
      code: "pr_not_found",
      retryAt: null,
    });
    expect(await db.select().from(prDetailCache)).toHaveLength(1);
  });

  it.each([
    "network",
    "rate_limited",
    "github_unavailable",
    "unknown",
  ] as const)(
    "%s shows the stored copy with its load time when there is one",
    async (code) => {
      await storeRow("mine");
      await loadPrPage(SAMPLE_REF, deps(open()));
      const retryAt = new Date("2026-12-11T09:00:00Z");
      const later = new Date("2026-12-11T08:30:00Z");
      const result = await loadPrPage(
        SAMPLE_REF,
        failing(code, code === "rate_limited" ? retryAt : undefined),
      );
      expect(result.result).toBe("ready_stored");
      if (result.result !== "ready_stored") return;
      expect(result.reason).toBe(code);
      expect(result.list).toBe("mine");
      expect(result.detail.loadedAt).toBe(NOW.toISOString());
      expect(result.detail.loadedAt).not.toBe(later.toISOString());
      expect(result.retryAt).toBe(
        code === "rate_limited" ? retryAt.toISOString() : null,
      );
    },
  );

  it.each([
    "network",
    "rate_limited",
    "github_unavailable",
    "unknown",
  ] as const)("%s is an error when nothing is stored", async (code) => {
    await storeRow();
    const retryAt =
      code === "rate_limited" ? new Date("2026-12-11T09:00:00Z") : undefined;
    const result = await loadPrPage(SAMPLE_REF, failing(code, retryAt));
    expect(result).toEqual({
      result: "error",
      code,
      retryAt: retryAt ? retryAt.toISOString() : null,
    });
  });

  it.each(["token_rejected", "sso_required"] as const)(
    "%s never shows a stored copy",
    async (code) => {
      await storeRow();
      await loadPrPage(SAMPLE_REF, deps(open()));
      const result = await loadPrPage(SAMPLE_REF, failing(code));
      expect(result).toMatchObject({ result: "error", code });
    },
  );

  it("is not_connected without a token", async () => {
    const result = await loadPrPage(
      SAMPLE_REF,
      deps(open(), { getClient: () => null }),
    );
    expect(result).toEqual({
      result: "error",
      code: "not_connected",
      retryAt: null,
    });
  });

  it("still loads live, without marks, when the database is down", async () => {
    const result = await loadPrPage(
      SAMPLE_REF,
      deps(open(), {
        getDb: () => {
          throw new Error("connect ECONNREFUSED");
        },
      }),
    );
    expect(result).toMatchObject({
      result: "ready",
      tracked: false,
      list: null,
    });
  });
});

describe("marks follow the content", () => {
  it("clears a viewed mark whose file changed or vanished and keeps the others", async () => {
    await storeRow();
    await db.insert(prViewedFiles).values([
      {
        nodeId: SAMPLE_NODE_ID,
        path: "src/a.ts",
        contentSha: "sha-a-1",
        viewedAt: NOW,
      },
      {
        nodeId: SAMPLE_NODE_ID,
        path: "src/b.ts",
        contentSha: "OLD-SHA",
        viewedAt: NOW,
      },
      {
        nodeId: SAMPLE_NODE_ID,
        path: "gone.ts",
        contentSha: "x",
        viewedAt: NOW,
      },
    ]);
    const result = await loadPrPage(SAMPLE_REF, deps(open()));
    if (result.result !== "ready") throw new Error("expected ready");
    expect(result.marks.viewed).toEqual({ "src/a.ts": true });
    const left = await db.select().from(prViewedFiles);
    expect(left.map((row) => row.path)).toEqual(["src/a.ts"]);
  });

  it("removes a done mark whose comment or review is gone and keeps the others", async () => {
    await storeRow();
    await db.insert(prDoneItems).values([
      { nodeId: SAMPLE_NODE_ID, itemId: "IC_1", doneAt: NOW },
      { nodeId: SAMPLE_NODE_ID, itemId: "PRR_1", doneAt: NOW },
      { nodeId: SAMPLE_NODE_ID, itemId: "IC_deleted", doneAt: NOW },
    ]);
    const result = await loadPrPage(SAMPLE_REF, deps(open()));
    if (result.result !== "ready") throw new Error("expected ready");
    expect(Object.keys(result.marks.done).sort()).toEqual(["IC_1", "PRR_1"]);
  });
});

describe("the stored copy", () => {
  it("drops patches above 8 MB, and the files then say the diff is not stored", async () => {
    await storeRow();
    const huge = "+" + "x".repeat(9 * 1024 * 1024);
    const detail = sampleDetail({
      files: [
        {
          path: "src/big.ts",
          previousPath: null,
          changeType: "modified",
          additions: 1,
          deletions: 0,
          sha: "sha-big",
          diff: { kind: "text", patch: `@@ -1 +1 @@\n${huge}` },
        },
        {
          path: "src/a.ts",
          previousPath: null,
          changeType: "modified",
          additions: 1,
          deletions: 1,
          sha: "sha-a-1",
          diff: { kind: "text", patch: PATCH_A },
        },
      ],
    });
    const live = await loadPrPage(SAMPLE_REF, deps(open(detail)));
    if (live.result !== "ready") throw new Error("expected ready");
    // The live view still has the patches.
    expect(live.detail.files[0].diff.kind).toBe("text");

    const [stored] = await db.select().from(prDetailCache);
    expect(stored.patchesStored).toBe(false);

    const offline = await loadPrPage(
      SAMPLE_REF,
      deps(async () => {
        throw new GithubError("network");
      }),
    );
    if (offline.result !== "ready_stored")
      throw new Error("expected a stored copy");
    expect(offline.detail.files.map((f) => f.diff)).toEqual([
      { kind: "none", reason: "not_stored" },
      { kind: "none", reason: "not_stored" },
    ]);
  });

  it("is replaced by each successful load", async () => {
    await storeRow();
    await loadPrPage(SAMPLE_REF, deps(open(sampleDetail({ title: "First" }))));
    await loadPrPage(SAMPLE_REF, deps(open(sampleDetail({ title: "Second" }))));
    const cached = await db.select().from(prDetailCache);
    expect(cached).toHaveLength(1);
    expect((cached[0].payload as { title: string }).title).toBe("Second");
  });
});
