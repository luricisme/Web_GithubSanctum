import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { activityEntries, findingOutcomes } from "@/server/db/schema";
import {
  deleteComment,
  editComment,
  restoreComment,
  setDraftFields,
} from "@/server/review/edit";
import { prepareSubmit, submitReview } from "@/server/review/submit";
import {
  ensureDraft,
  getDraftRow,
  insertComments,
} from "@/server/review/store";

// A self-review: findings only for me, never sent (specs/007-ai-review-line-comments/spec.md US6).
const db = getDb();
const NODE = "PR_mine_1";
const REF = { owner: "acme-co", repo: "shop", number: 1 };
const OID = "a".repeat(40);

const reset = async () => {
  await db.execute(sql`delete from review_drafts`);
  await db.execute(sql`delete from finding_outcomes`);
  await db.execute(sql`delete from activity_entries`);
};
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(reset);
afterAll(async () => {
  await reset();
  await db.$client.end();
});

const finding = (body: string, line: number) => ({
  source: "ai" as const,
  path: "src/a.ts",
  side: "RIGHT" as const,
  line,
  anchoredOid: OID,
  severity: "minor" as const,
  ruleTitle: "No any",
  ruleSetName: "TS",
  body,
});

describe("a self draft", () => {
  it("has no verdict, takes no verdict or summary to send, and is never submittable", async () => {
    const draft = await ensureDraft(NODE, REF, "self");
    expect(draft.verdict).toBeNull();
    await expect(
      setDraftFields({
        nodeId: NODE,
        expectedVersion: draft.version,
        verdict: "APPROVE",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    const never = {
      now: () => new Date(),
      readLive: async () => {
        throw new Error("a self-review must not even read GitHub");
      },
      readPending: async () => null,
      deletePending: async () => undefined,
      createReview: async () => {
        throw new Error("a self-review must never be sent");
      },
      findSubmitted: async () => null,
    };
    expect(await prepareSubmit(NODE, never, db)).toMatchObject({
      ok: false,
      code: "not_submittable",
    });
    expect(
      await submitReview(
        {
          nodeId: NODE,
          headOid: OID,
          verdict: "COMMENT",
          summary: "",
          expectedVersion: draft.version,
        },
        never,
        db,
      ),
    ).toMatchObject({ ok: false, code: "not_submittable" });
    expect(await db.select().from(activityEntries)).toHaveLength(0);
  });

  it("dismisses with a reason, remembers it, and a restore removes the outcome", async () => {
    await ensureDraft(NODE, REF, "self");
    const [a, b] = await insertComments(NODE, [
      finding("one", 1),
      finding("two", 2),
    ]);
    const gone = await deleteComment({
      id: a.id,
      expectedVersion: a.version,
      reason: "not_relevant",
    });
    expect(gone).toMatchObject({
      state: "deleted",
      deleteReason: "not_relevant",
    });
    expect(
      (await db.select().from(findingOutcomes)).map((o) => [
        o.outcome,
        o.reason,
      ]),
    ).toEqual([["dismissed", "not_relevant"]]);
    await restoreComment({ id: a.id, expectedVersion: gone.version });
    expect(await db.select().from(findingOutcomes)).toHaveLength(0);
    // a dismissal with no reason is fine too
    await deleteComment({ id: b.id, expectedVersion: b.version });
    expect((await db.select().from(findingOutcomes))[0]).toMatchObject({
      outcome: "dismissed",
      reason: null,
    });
  });

  it("can be edited like any draft, and stays a self draft", async () => {
    await ensureDraft(NODE, REF, "self");
    const [a] = await insertComments(NODE, [finding("one", 1)]);
    const edited = await editComment({
      id: a.id,
      expectedVersion: a.version,
      body: "reworded",
    });
    expect(edited.edited).toBe(true);
    expect((await getDraftRow(NODE, db))?.mode).toBe("self");
  });
});
