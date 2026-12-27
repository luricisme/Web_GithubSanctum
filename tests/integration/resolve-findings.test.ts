import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import {
  draftComments,
  findingOutcomes,
  reviewDrafts,
} from "@/server/db/schema";
import {
  markFindingsFixed,
  readFindingTargets,
} from "@/server/resolve/findings";

// Feature 009, US5: only active AI findings of my own self-review draft can be fixed, and a pushed fix is
// remembered as `fixed` without any comment text.

const db = getDb();
const SELF = "PR_find_self";
const REVIEW = "PR_find_review";

async function draft(nodeId: string, mode: "self" | "review") {
  await db
    .insert(reviewDrafts)
    .values({ nodeId, owner: "octo", repo: "findrepo", number: 7, mode });
}
async function finding(
  nodeId: string,
  over: Partial<typeof draftComments.$inferInsert> = {},
) {
  const [row] = await db
    .insert(draftComments)
    .values({
      nodeId,
      source: "ai",
      path: "src/a.ts",
      side: "RIGHT",
      line: 4,
      anchoredOid: "a".repeat(40),
      severity: "major",
      ruleTitle: "No magic numbers",
      ruleSetName: "General",
      explanation: "A literal 42 appears.",
      body: "Name this constant.",
      ...over,
    })
    .returning();
  return row;
}

const clean = async () => {
  await db.execute(
    sql`delete from review_drafts where node_id in (${SELF}, ${REVIEW})`,
  );
  await db.delete(findingOutcomes).where(eq(findingOutcomes.repo, "findrepo"));
};
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(clean);
afterAll(async () => {
  await clean();
  await db.$client.end();
});

describe("readFindingTargets", () => {
  it("returns active AI findings of my self-review as targets, with severity, rule and text", async () => {
    await draft(SELF, "self");
    const a = await finding(SELF);
    const map = await readFindingTargets(db, SELF, [a.id]);
    const target = map.get(`finding:${a.id}`);
    expect(target).toMatchObject({
      kind: "finding",
      path: "src/a.ts",
      line: 4,
      outdated: false,
    });
    expect(target?.comments[0].author).toBe("self-review");
    expect(target?.comments[0].body).toContain(
      "Severity: major · Rule: No magic numbers",
    );
    expect(target?.comments[0].body).toContain("A literal 42 appears.");
    expect(target?.comments[0].body).toContain(
      "Draft comment: Name this constant.",
    );
  });

  it("leaves out a deleted finding, a comment of mine, another PR's draft and a review of someone else's PR", async () => {
    await draft(SELF, "self");
    await draft(REVIEW, "review");
    const deleted = await finding(SELF, {
      state: "deleted",
      deleteReason: "wrong",
    });
    const mine = await finding(SELF, { source: "mine" });
    const foreign = await finding(REVIEW);
    const map = await readFindingTargets(db, SELF, [
      deleted.id,
      mine.id,
      foreign.id,
    ]);
    expect([...map.keys()]).toEqual([]);
    expect([
      ...(await readFindingTargets(db, REVIEW, [foreign.id])).keys(),
    ]).toEqual([]);
    expect([...(await readFindingTargets(db, SELF, [])).keys()]).toEqual([]);
  });
});

describe("markFindingsFixed", () => {
  it("records a fixed outcome for the findings of the pushed proposals, with the commit and no text", async () => {
    await draft(SELF, "self");
    const a = await finding(SELF);
    const b = await finding(SELF, { ruleTitle: null });
    await markFindingsFixed(
      db,
      [
        { ref: `finding:${a.id}`, targetKind: "finding" },
        { ref: `finding:${b.id}`, targetKind: "finding" },
        { ref: "thread:T1", targetKind: "thread" },
      ],
      { owner: "octo", repo: "findrepo", number: 7 },
      "abcdef1234567890abcdef1234567890abcdef12",
    );
    const rows = await db
      .select()
      .from(findingOutcomes)
      .where(eq(findingOutcomes.repo, "findrepo"));
    expect(
      rows.map((r) => [r.commentId, r.outcome, r.reason, r.ruleTitle]).sort(),
    ).toEqual(
      [
        [a.id, "fixed", "commit abcdef1", "No magic numbers"],
        [b.id, "fixed", "commit abcdef1", null],
      ].sort(),
    );
    expect(JSON.stringify(rows)).not.toContain("Name this constant");
  });
});
