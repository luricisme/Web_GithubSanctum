import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import {
  findingOutcomes,
  pullRequests,
  reviewDrafts,
} from "@/server/db/schema";
import { deleteComment, editComment } from "@/server/review/edit";
import {
  closeDraft,
  closeDraftForRef,
  countClosedDrafts,
  listClosedDrafts,
  purgeClosedDrafts,
  reconcileDrafts,
} from "@/server/review/lifecycle";
import { ensureDraft, getDraft, insertComments } from "@/server/review/store";
import type { GithubClient } from "@/server/github";

// What happens to a draft when its PR ends (research R11).
const db = getDb();
const OID = "e".repeat(40);
const REF = { owner: "acme", repo: "web", number: 7 };
const T0 = new Date("2026-12-14T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const fakeClient = {} as GithubClient;

const reset = async () => {
  await db.execute(sql`delete from review_drafts`);
  await db.execute(sql`delete from finding_outcomes`);
  await db.execute(sql`delete from pull_requests`);
  await db.execute(sql`delete from fetch_runs`);
};
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(reset);
afterAll(async () => {
  await reset();
  await db.$client.end();
});

const comment = (body = "text", over: Record<string, unknown> = {}) => ({
  source: "ai" as const,
  path: "a.ts",
  side: "RIGHT" as const,
  line: 1,
  anchoredOid: OID,
  body,
  ...over,
});

async function draftWith(nodeId: string, bodies: string[], ref = REF) {
  await ensureDraft(nodeId, ref, "review");
  return insertComments(
    nodeId,
    bodies.map((b, i) => comment(b, { line: i + 1 })),
  );
}

describe("closeDraft", () => {
  it("keeps a draft with unsent comments read-only and stamps the time", async () => {
    await draftWith("N1", ["one"]);
    expect(await closeDraft("N1", T0)).toBe("kept");
    const view = await getDraft("N1");
    expect(view?.state).toBe("closed_readonly");
    const [row] = await db.select().from(reviewDrafts);
    expect(row.closedAt?.toISOString()).toBe(T0.toISOString());
    // a second sighting does not move the time: the 30 days start at the first one
    expect(await closeDraft("N1", new Date(T0.getTime() + 5 * DAY))).toBe(
      "none",
    );
    expect(
      (await db.select().from(reviewDrafts))[0].closedAt?.toISOString(),
    ).toBe(T0.toISOString());
  });

  it("deletes a draft with nothing unsent: no comments, or all of them deleted, or already submitted", async () => {
    await ensureDraft("EMPTY", REF, "review");
    expect(await closeDraft("EMPTY", T0)).toBe("deleted");

    const [c] = await draftWith("ALLGONE", ["x"], { ...REF, number: 8 });
    await deleteComment({ id: c.id, expectedVersion: c.version });
    expect(await closeDraft("ALLGONE", T0)).toBe("deleted");

    await draftWith("SENT", ["x"], { ...REF, number: 9 });
    await db
      .update(reviewDrafts)
      .set({ state: "submitted", submittedAt: T0 })
      .where(eq(reviewDrafts.nodeId, "SENT"));
    expect(await closeDraft("SENT", T0)).toBe("deleted");
    expect(await closeDraft("NOPE", T0)).toBe("none");
  });

  it("finds the draft by the PR's address, ignoring letter case", async () => {
    await draftWith("N1", ["one"]);
    expect(
      await closeDraftForRef({ owner: "ACME", repo: "Web", number: 7 }, T0),
    ).toBe("kept");
    expect(
      await closeDraftForRef({ owner: "acme", repo: "web", number: 99 }, T0),
    ).toBe("none");
  });
});

describe("reconcileDrafts", () => {
  const states =
    (map: Record<string, "open" | "merged" | "closed">) =>
    async (_c: GithubClient, ids: readonly string[]) => {
      expect([...ids].sort()).toEqual(Object.keys(map).sort());
      return map;
    };

  it("closes the drafts whose PR GitHub reports merged or closed and leaves one that is only unlisted", async () => {
    await draftWith("MERGED", ["x"], { ...REF, number: 1 });
    await draftWith("OPEN_HIDDEN", ["x"], { ...REF, number: 2 });
    const closed = await reconcileDrafts(
      fakeClient,
      T0,
      db,
      states({ MERGED: "merged", OPEN_HIDDEN: "open" }),
    );
    expect(closed).toBe(1);
    const rows = Object.fromEntries(
      (await db.select().from(reviewDrafts)).map((r) => [r.nodeId, r.state]),
    );
    expect(rows).toEqual({ MERGED: "closed_readonly", OPEN_HIDDEN: "open" });
  });

  it("does not ask about drafts that are in the fetched lists, or that have nothing unsent", async () => {
    await draftWith("LISTED", ["x"], { ...REF, number: 3 });
    await ensureDraft("EMPTY", { ...REF, number: 4 }, "review");
    await db.insert(pullRequests).values({
      list: "review",
      nodeId: "LISTED",
      owner: "acme",
      repo: "web",
      number: 3,
      title: "t",
      url: "https://github.com/acme/web/pull/3",
      authorLogin: "a",
      headRef: "h",
      baseRef: "b",
      isDraft: false,
      ciState: "none",
      reviewState: "pending",
      updatedAt: T0,
      runId: await runId(),
    });
    let asked = false;
    const closed = await reconcileDrafts(fakeClient, T0, db, async () => {
      asked = true;
      return {};
    });
    expect(asked).toBe(false);
    expect(closed).toBe(0);
  });

  it("never fails when GitHub does, and does nothing without a client", async () => {
    await draftWith("N1", ["x"]);
    expect(
      await reconcileDrafts(fakeClient, T0, db, async () => {
        throw new Error("boom ghp_" + "a".repeat(30));
      }),
    ).toBe(0);
    expect(await reconcileDrafts(null, T0, db)).toBe(0);
    expect((await db.select().from(reviewDrafts))[0].state).toBe("open");
  });

  async function runId() {
    const [row] = await db.execute(
      sql`insert into fetch_runs (trigger, status, started_at) values ('manual', 'success', now()) returning id`,
    );
    return row.id as number;
  }
});

describe("purgeClosedDrafts", () => {
  it("deletes only drafts closed for more than 30 days, keeps their outcomes and writes left_unposted", async () => {
    await draftWith("OLD", ["x"], { ...REF, number: 1 });
    await draftWith("NEW", ["y"], { ...REF, number: 2 });
    await closeDraft("OLD", new Date(T0.getTime() - 31 * DAY));
    await closeDraft("NEW", new Date(T0.getTime() - 29 * DAY));
    expect(await purgeClosedDrafts(T0)).toBe(1);
    expect((await db.select().from(reviewDrafts)).map((r) => r.nodeId)).toEqual(
      ["NEW"],
    );
    expect(
      (await db.select().from(findingOutcomes)).map((o) => o.outcome),
    ).toEqual(["left_unposted"]);
  });
});

describe("a read-only draft", () => {
  it("refuses every edit, lists with days left, and counts", async () => {
    const [c] = await draftWith("N1", ["keep me"]);
    await closeDraft("N1", new Date(T0.getTime() - 10 * DAY));
    await expect(
      editComment({ id: c.id, expectedVersion: c.version, body: "x" }),
    ).rejects.toMatchObject({ code: "read_only" });
    await expect(
      deleteComment({ id: c.id, expectedVersion: c.version }),
    ).rejects.toMatchObject({ code: "read_only" });
    expect(await countClosedDrafts()).toBe(1);
    const list = await listClosedDrafts(T0);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      nodeId: "N1",
      owner: "acme",
      number: 7,
      daysLeft: 20,
    });
    expect(list[0].comments.map((x) => x.body)).toEqual(["keep me"]);
  });

  it("is never deleted by a fetch that no longer lists its PR", async () => {
    await draftWith("HIDDEN", ["x"]);
    // replaceInbox deletes pull_requests as a whole and prunes by membership; drafts are not in it
    await db.execute(sql`delete from pull_requests`);
    expect(await getDraft("HIDDEN")).not.toBeNull();
  });
});
