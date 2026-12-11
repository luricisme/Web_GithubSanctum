import { sql } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { setDiffLayout, setDone, setViewed } from "@/app/pr/actions";
import { prDetailSchema } from "@/lib/pr/schema";
import { getDb } from "@/server/db/client";
import { writeCache } from "@/server/pr/cache";
import { getSettings } from "@/server/settings/store";
import { SAMPLE_NODE_ID, sampleDetail } from "../support/pr-detail-sample";

// setViewed and setDiffLayout against the real database (the setDone and recordOpen cases are
// added with their stories). They write locally and never call GitHub.

const db = getDb();

afterAll(async () => {
  await db.execute(sql`delete from settings`);
  await db.$client.end();
});

async function clean() {
  await db.execute(
    sql`truncate pr_detail_cache, pr_open_state, pr_viewed_files, pr_done_items, pull_requests, fetch_runs restart identity cascade`,
  );
  await db.execute(sql`delete from settings`);
}

async function storeRow() {
  const [run] = await db.execute(
    sql`insert into fetch_runs (trigger, started_at, status) values ('manual', now(), 'success') returning id`,
  );
  await db.execute(
    sql`insert into pull_requests
        (list, node_id, owner, repo, number, title, url, author_login, head_ref, base_ref,
         is_draft, ci_state, review_state, updated_at, run_id)
        values ('mine', ${SAMPLE_NODE_ID}, 'lumen-works', 'billing-api', 482, 't',
                'https://github.com/lumen-works/billing-api/pull/482', 'alex-rivera', 'h', 'b',
                false, 'none', 'pending', now(), ${run.id})`,
  );
}

async function cacheDetail() {
  await writeCache(
    db,
    prDetailSchema.parse({
      ...sampleDetail(),
      loadedAt: "2026-12-11T08:00:00.000Z",
    }),
  );
}

const doneRows = () =>
  db.execute<{ item_id: string }>(
    sql`select item_id from pr_done_items order by item_id`,
  );

const viewedRows = () =>
  db.execute<{ path: string; content_sha: string }>(
    sql`select path, content_sha from pr_viewed_files order by path`,
  );

let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  await clean();
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(() => fetchSpy.mockRestore());

describe("setViewed", () => {
  it("inserts the mark with the cached file's sha, and deletes it again", async () => {
    await storeRow();
    await cacheDetail();
    const input = { nodeId: SAMPLE_NODE_ID, path: "src/a.ts", viewed: true };
    expect(await setViewed(input)).toEqual({ ok: true });
    expect([...(await viewedRows())]).toEqual([
      { path: "src/a.ts", content_sha: "sha-a-1" },
    ]);
    // Marking twice is one row.
    expect(await setViewed(input)).toEqual({ ok: true });
    expect([...(await viewedRows())]).toHaveLength(1);

    expect(await setViewed({ ...input, viewed: false })).toEqual({ ok: true });
    expect([...(await viewedRows())]).toEqual([]);
  });

  it("refuses a pull request that is not stored", async () => {
    await cacheDetail();
    const result = await setViewed({
      nodeId: "PR_unknown",
      path: "src/a.ts",
      viewed: true,
    });
    expect(result).toMatchObject({ ok: false, code: "not_stored" });
    expect([...(await viewedRows())]).toEqual([]);
  });

  it("refuses a path that is not in the cached file list", async () => {
    await storeRow();
    await cacheDetail();
    const result = await setViewed({
      nodeId: SAMPLE_NODE_ID,
      path: "src/missing.ts",
      viewed: true,
    });
    expect(result).toMatchObject({ ok: false, code: "unknown_file" });
    expect([...(await viewedRows())]).toEqual([]);
  });

  it("refuses when there is no cached copy at all", async () => {
    await storeRow();
    expect(
      await setViewed({
        nodeId: SAMPLE_NODE_ID,
        path: "src/a.ts",
        viewed: true,
      }),
    ).toMatchObject({ ok: false, code: "unknown_file" });
  });

  it("refuses malformed input without touching the database", async () => {
    await storeRow();
    await cacheDetail();
    for (const input of [
      null,
      undefined,
      "x",
      {},
      { nodeId: SAMPLE_NODE_ID, path: "src/a.ts" },
      { nodeId: SAMPLE_NODE_ID, path: "src/a.ts", viewed: "yes" },
      { nodeId: "", path: "src/a.ts", viewed: true },
      { nodeId: SAMPLE_NODE_ID, path: "", viewed: true },
      { nodeId: SAMPLE_NODE_ID, path: "x".repeat(5000), viewed: true },
    ]) {
      expect(await setViewed(input)).toMatchObject({
        ok: false,
        code: "invalid_input",
      });
    }
    expect([...(await viewedRows())]).toEqual([]);
  });

  it("gives plain words and never an exception, error text or SQL", async () => {
    const result = await setViewed({ nodeId: "", path: "", viewed: true });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).not.toMatch(/select|insert|postgres|zod|error/i);
    }
  });

  it("never calls GitHub", async () => {
    await storeRow();
    await cacheDetail();
    await setViewed({ nodeId: SAMPLE_NODE_ID, path: "src/a.ts", viewed: true });
    await setViewed({
      nodeId: SAMPLE_NODE_ID,
      path: "src/a.ts",
      viewed: false,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("setDiffLayout", () => {
  it("saves unified and split", async () => {
    expect(await setDiffLayout({ layout: "split" })).toEqual({ ok: true });
    expect((await getSettings()).settings.diffLayout).toBe("split");
    expect(await setDiffLayout({ layout: "unified" })).toEqual({ ok: true });
    expect((await getSettings()).settings.diffLayout).toBe("unified");
  });

  it("accepts those two only", async () => {
    await setDiffLayout({ layout: "split" });
    for (const input of [
      { layout: "wide" },
      { layout: "" },
      { layout: 1 },
      {},
      null,
      "split",
    ]) {
      expect(await setDiffLayout(input)).toMatchObject({
        ok: false,
        code: "invalid_input",
      });
    }
    expect((await getSettings()).settings.diffLayout).toBe("split");
  });

  it("never calls GitHub", async () => {
    await setDiffLayout({ layout: "split" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("setDone", () => {
  const input = { nodeId: SAMPLE_NODE_ID, itemId: "IC_1", done: true };

  it("inserts the mark for a general comment or a review, and deletes it again", async () => {
    await storeRow();
    await cacheDetail();
    expect(await setDone(input)).toEqual({ ok: true });
    expect(await setDone({ ...input, itemId: "PRR_1" })).toEqual({ ok: true });
    expect([...(await doneRows())].map((row) => row.item_id)).toEqual([
      "IC_1",
      "PRR_1",
    ]);
    // Marking twice is one row.
    expect(await setDone(input)).toEqual({ ok: true });
    expect([...(await doneRows())]).toHaveLength(2);

    expect(await setDone({ ...input, done: false })).toEqual({ ok: true });
    expect([...(await doneRows())].map((row) => row.item_id)).toEqual([
      "PRR_1",
    ]);
  });

  it("refuses a pull request that is not stored", async () => {
    await cacheDetail();
    expect(await setDone(input)).toMatchObject({
      ok: false,
      code: "not_stored",
    });
    expect([...(await doneRows())]).toEqual([]);
  });

  it("refuses a commit, a thread comment, a thread and an id that does not exist", async () => {
    await storeRow();
    await cacheDetail();
    for (const itemId of ["PRC_1", "TC_1", "PRT_1", "IC_unknown"]) {
      expect(await setDone({ ...input, itemId })).toMatchObject({
        ok: false,
        code: "unknown_item",
      });
    }
    expect([...(await doneRows())]).toEqual([]);
  });

  it("refuses malformed input", async () => {
    await storeRow();
    await cacheDetail();
    for (const bad of [
      null,
      {},
      { nodeId: SAMPLE_NODE_ID, itemId: "IC_1" },
      { nodeId: SAMPLE_NODE_ID, itemId: "IC_1", done: "yes" },
      { nodeId: "", itemId: "IC_1", done: true },
      { nodeId: SAMPLE_NODE_ID, itemId: "", done: true },
      { nodeId: SAMPLE_NODE_ID, itemId: "x".repeat(300), done: true },
    ]) {
      expect(await setDone(bad)).toMatchObject({
        ok: false,
        code: "invalid_input",
      });
    }
    expect([...(await doneRows())]).toEqual([]);
  });

  it("writes locally and never calls GitHub", async () => {
    await storeRow();
    await cacheDetail();
    await setDone(input);
    await setDone({ ...input, done: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
