import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anchorsFromFiles } from "@/lib/ai/anchor";
import { getDb } from "@/server/db/client";
import {
  activityEntries,
  draftComments,
  reviewDrafts,
} from "@/server/db/schema";
import { GithubError, type PendingReviewRead } from "@/server/github";
import { deleteComment, editComment } from "@/server/review/edit";
import {
  importPendingReview,
  pendingDiffers,
} from "@/server/review/pending-sync";
import { getCommentRows, getDraft, getDraftRow } from "@/server/review/store";
import { submitReview, type SubmitDeps } from "@/server/review/submit";
import type { Live } from "@/server/review/live";

const db = getDb();
const NODE = "PR_shop_7";
const REF = { owner: "acme-co", repo: "shop", number: 7 };
const HEAD = "a".repeat(40);

const pending = (
  comments: PendingReviewRead["comments"],
  body = "",
): PendingReviewRead => ({
  reviewId: 31,
  body,
  comments,
});
const pc = (
  n: number,
  over: Partial<PendingReviewRead["comments"][number]> = {},
) => ({
  nodeId: `PRRC_${n}`,
  path: "src/a.ts",
  line: n + 1,
  startLine: null,
  side: "RIGHT" as const,
  body: `From GitHub ${n}`,
  commitId: HEAD,
  outdated: false,
  ...over,
});

const reset = async () => {
  await db.execute(sql`delete from review_drafts`);
  await db.execute(sql`delete from activity_entries`);
  await db.execute(sql`delete from finding_outcomes`);
};
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(reset);
afterAll(async () => {
  await reset();
  await db.$client.end();
});

describe("importing a pending review", () => {
  it("inserts github_pending comments with their GitHub id, and once only", async () => {
    expect(
      await importPendingReview(NODE, REF, pending([pc(1), pc(2)]), db),
    ).toBe(2);
    expect(
      await importPendingReview(NODE, REF, pending([pc(1), pc(2)]), db),
    ).toBe(0);
    const view = await getDraft(NODE);
    expect(view?.comments.map((c) => [c.source, c.body, c.line])).toEqual([
      ["github_pending", "From GitHub 1", 2],
      ["github_pending", "From GitHub 2", 3],
    ]);
    const rows = await getCommentRows(NODE, db);
    expect(rows.map((r) => r.githubCommentId)).toEqual(["PRRC_1", "PRRC_2"]);
    expect(rows[0]).toMatchObject({
      anchoredOid: HEAD,
      originalBody: "From GitHub 1",
      edited: false,
    });
  });

  it("keeps my local edit when GitHub's text differs, and flags the difference", async () => {
    await importPendingReview(NODE, REF, pending([pc(1)]), db);
    const [row] = await getCommentRows(NODE, db);
    await editComment(
      { id: row.id, expectedVersion: row.version, body: "My edit." },
      db,
    );
    await importPendingReview(
      NODE,
      REF,
      pending([pc(1, { body: "Changed on github.com" })]),
      db,
    );
    const [after] = await getCommentRows(NODE, db);
    expect(after).toMatchObject({
      body: "My edit.",
      githubFlag: "changed_on_github",
    });
    // and the flag clears when GitHub's text is what was imported again
    await importPendingReview(NODE, REF, pending([pc(1)]), db);
    expect((await getCommentRows(NODE, db))[0].githubFlag).toBeNull();
  });

  it("flags a comment that is gone from GitHub, and everything when the pending review is gone", async () => {
    await importPendingReview(NODE, REF, pending([pc(1), pc(2)]), db);
    await importPendingReview(NODE, REF, pending([pc(1)]), db);
    const flags = (await getCommentRows(NODE, db)).map((r) => r.githubFlag);
    expect(flags).toEqual([null, "missing_on_github"]);
    await importPendingReview(NODE, REF, null, db);
    expect((await getCommentRows(NODE, db)).map((r) => r.githubFlag)).toEqual([
      "missing_on_github",
      "missing_on_github",
    ]);
  });

  it("edits and deletes like any comment, and a deleted one is not imported again", async () => {
    await importPendingReview(NODE, REF, pending([pc(1)]), db);
    const [row] = await getCommentRows(NODE, db);
    await deleteComment({ id: row.id, expectedVersion: row.version }, db);
    expect(await importPendingReview(NODE, REF, pending([pc(1)]), db)).toBe(0);
    expect(
      (await getCommentRows(NODE, db)).filter((r) => r.state === "active"),
    ).toHaveLength(0);
  });

  it("offers the pending review's summary once, only when mine is empty, and never imports an empty review", async () => {
    await importPendingReview(
      NODE,
      REF,
      pending([pc(1)], "Notes from github.com"),
      db,
    );
    expect((await getDraftRow(NODE, db))?.summary).toBe(
      "Notes from github.com",
    );
    await db
      .update(reviewDrafts)
      .set({ summary: "Mine." })
      .where(eq(reviewDrafts.nodeId, NODE));
    await importPendingReview(NODE, REF, pending([pc(1)], "Other notes"), db);
    expect((await getDraftRow(NODE, db))?.summary).toBe("Mine.");
    expect(
      await importPendingReview(
        "OTHER",
        { ...REF, number: 9 },
        pending([], ""),
        db,
      ),
    ).toBe(0);
    expect(await getDraftRow("OTHER", db)).toBeNull();
  });

  it("refuses text that is empty or over the limit, and does nothing for a self-review or a closed draft", async () => {
    expect(
      await importPendingReview(
        NODE,
        REF,
        pending([pc(1, { body: "  " }), pc(2, { body: "x".repeat(60_001) })]),
        db,
      ),
    ).toBe(0);
    await db
      .update(reviewDrafts)
      .set({ state: "closed_readonly", closedAt: new Date() })
      .where(eq(reviewDrafts.nodeId, NODE));
    expect(await importPendingReview(NODE, REF, pending([pc(3)]), db)).toBe(0);
    await db.insert(reviewDrafts).values({
      nodeId: "SELF",
      owner: "a",
      repo: "b",
      number: 1,
      mode: "self",
    });
    expect(
      await importPendingReview(
        "SELF",
        { owner: "a", repo: "b", number: 1 },
        pending([pc(4)]),
        db,
      ),
    ).toBe(0);
  });

  it("says whether GitHub's copy differs from what the draft holds", async () => {
    await importPendingReview(NODE, REF, pending([pc(1)]), db);
    const rows = await getCommentRows(NODE, db);
    expect(pendingDiffers(pending([pc(1)]), rows)).toBe(false);
    expect(pendingDiffers(pending([pc(1), pc(2)]), rows)).toBe(true);
    expect(pendingDiffers(pending([pc(1, { body: "x" })]), rows)).toBe(true);
    expect(pendingDiffers(pending([]), rows)).toBe(true);
  });
});

describe("replacing the pending review on submit", () => {
  const anchors = anchorsFromFiles([
    {
      path: "src/a.ts",
      previousPath: null,
      changeType: "modified",
      patch: "@@ -1,2 +1,6 @@\n a\n+b\n+c\n+d\n+e\n f",
    },
  ]);
  const open = (): Live => ({
    kind: "open",
    nodeId: NODE,
    target: {
      owner: "acme-co",
      repo: "shop",
      number: 7,
      headOid: HEAD,
      baseOid: "c".repeat(40),
      headRefName: "f",
      baseRefName: "main",
      headRepo: "acme-co/shop",
      baseRepo: "acme-co/shop",
      cloneUrl: "https://github.com/acme-co/shop.git",
    },
    viewerLogin: "me",
    mine: false,
    anchors,
  });
  const deps = (over: Partial<SubmitDeps> = {}) => {
    const order: string[] = [];
    const d: SubmitDeps & { order: string[] } = {
      order,
      now: () => new Date("2026-12-14T10:00:00Z"),
      readLive: async () => open(),
      readPending: async () => ({ reviewId: 31, differs: false }),
      deletePending: async () => void order.push("delete"),
      createReview: async () => {
        order.push("create");
        return {
          id: 77,
          url: "https://github.com/acme-co/shop/pull/7#pullrequestreview-77",
        };
      },
      findSubmitted: async () => null,
      ...over,
    };
    return d;
  };

  async function draftOf() {
    await importPendingReview(NODE, REF, pending([pc(1), pc(2)]), db);
    return (await getDraftRow(NODE, db))!;
  }

  it("deletes it, then posts the whole draft as one review, and logs both", async () => {
    const draft = await draftOf();
    const d = deps();
    const result = await submitReview(
      {
        nodeId: NODE,
        headOid: HEAD,
        verdict: "COMMENT",
        summary: "",
        expectedVersion: draft.version,
      },
      d,
      db,
    );
    expect(result).toMatchObject({ ok: true });
    expect(d.order).toEqual(["delete", "create"]);
    const kinds = (await db.select().from(activityEntries))
      .map((e) => e.kind)
      .sort();
    expect(kinds).toEqual(["pending_review_deleted", "review_submitted"]);
    const submitted = (await db.select().from(activityEntries)).find(
      (e) => e.kind === "review_submitted",
    );
    expect(submitted?.detail).toMatchObject({
      replacedPending: true,
      comments: { github_pending: 2, ai: 0, mine: 0 },
    });
  });

  it("keeps every comment, those from the pending review included, when the new review is refused", async () => {
    const draft = await draftOf();
    const d = deps({
      createReview: async () => {
        throw new GithubError("review_rejected");
      },
    });
    const result = await submitReview(
      {
        nodeId: NODE,
        headOid: HEAD,
        verdict: "COMMENT",
        summary: "",
        expectedVersion: draft.version,
      },
      d,
      db,
    );
    expect(result).toMatchObject({ ok: false, code: "review_rejected" });
    expect(d.order).toEqual(["delete"]);
    const after = await getDraft(NODE);
    expect(after).toMatchObject({ state: "open", submitState: "idle" });
    expect(
      after?.comments.filter((c) => c.source === "github_pending"),
    ).toHaveLength(2);
    // and the draft can be sent again: the pending review is gone, so only the create runs
    const again = deps({ readPending: async () => null });
    expect(
      await submitReview(
        {
          nodeId: NODE,
          headOid: HEAD,
          verdict: "COMMENT",
          summary: "",
          expectedVersion: after!.version,
        },
        again,
        db,
      ),
    ).toMatchObject({ ok: true });
    expect(again.order).toEqual(["create"]);
  });

  it("does not delete it when nothing is sent, and does not touch GitHub when the delete itself fails", async () => {
    const draft = await draftOf();
    const stale = deps({
      readLive: async () => ({
        ...open(),
        target: {
          ...(open() as Extract<Live, { kind: "open" }>).target,
          headOid: "b".repeat(40),
        },
      }),
    });
    expect(
      await submitReview(
        {
          nodeId: NODE,
          headOid: HEAD,
          verdict: "COMMENT",
          summary: "",
          expectedVersion: draft.version,
        },
        stale,
        db,
      ),
    ).toMatchObject({ code: "head_moved" });
    expect(stale.order).toEqual([]);
    const failing = deps({
      deletePending: async () => {
        throw new GithubError("access_denied");
      },
    });
    expect(
      await submitReview(
        {
          nodeId: NODE,
          headOid: HEAD,
          verdict: "COMMENT",
          summary: "",
          expectedVersion: draft.version,
        },
        failing,
        db,
      ),
    ).toMatchObject({ ok: false, code: "access_denied" });
    expect(failing.order).toEqual([]);
    expect((await getDraftRow(NODE, db))?.submitState).toBe("idle");
    const count = await db
      .select()
      .from(draftComments)
      .where(eq(draftComments.nodeId, NODE));
    expect(count).toHaveLength(2);
  });
});
