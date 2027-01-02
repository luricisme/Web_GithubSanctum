import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { getDb } from "@/server/db/client";
import {
  activityEntries,
  draftComments,
  findingOutcomes,
  reviewDrafts,
} from "@/server/db/schema";
import { recordActivity, recordFindingOutcome } from "@/server/activity/record";
import {
  addMineComment,
  deleteComment,
  discardDraft,
  editComment,
  reanchorComment,
  removeEarlierAiComments,
  restoreComment,
  setDraftFields,
} from "@/server/review/edit";
import {
  ReviewStoreError,
  ensureDraft,
  getDraft,
  insertComments,
  updateCommentVersioned,
  updateDraftVersioned,
} from "@/server/review/store";

const db = getDb();
const OID = "c".repeat(40);
const REF = { owner: "acme", repo: "web", number: 7 };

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

const comment = (body = "Use a type.") => ({
  source: "ai" as const,
  path: "src/a.ts",
  side: "RIGHT" as const,
  line: 3,
  anchoredOid: OID,
  body,
});

describe("the draft", () => {
  it("is created once per PR and returned again", async () => {
    const first = await ensureDraft("N1", REF, "review");
    const again = await ensureDraft("N1", REF, "review");
    expect(again.nodeId).toBe(first.nodeId);
    expect(again.createdAt).toEqual(first.createdAt);
    expect((await getDraft("N1"))?.comments).toEqual([]);
  });

  it("replaces a submitted draft by a fresh one and refuses a closed one", async () => {
    await ensureDraft("N1", REF, "review");
    await insertComments("N1", [comment()]);
    await db
      .update(reviewDrafts)
      .set({ state: "submitted", submittedAt: new Date() })
      .where(eq(reviewDrafts.nodeId, "N1"));
    const fresh = await ensureDraft("N1", REF, "review");
    expect(fresh.state).toBe("open");
    expect((await getDraft("N1"))?.comments).toHaveLength(0);

    await db
      .update(reviewDrafts)
      .set({ state: "closed_readonly", closedAt: new Date() })
      .where(eq(reviewDrafts.nodeId, "N1"));
    await expect(ensureDraft("N1", REF, "review")).rejects.toMatchObject({
      code: "read_only",
    });
  });

  it("refuses to reuse a draft in the other mode", async () => {
    await ensureDraft("N1", REF, "review");
    await expect(ensureDraft("N1", REF, "self")).rejects.toBeInstanceOf(
      ReviewStoreError,
    );
  });
});

describe("comments", () => {
  it("strips control characters, keeps the original text and starts unedited", async () => {
    await ensureDraft("N1", REF, "review");
    const [row] = await insertComments("N1", [
      { ...comment("a\u0000b\u0007c\nd"), suggestion: "x\u0001y" },
    ]);
    expect(row.body).toBe("abc\nd");
    expect(row.suggestion).toBe("xy");
    expect(row.originalBody).toBe("abc\nd");
    expect(row.edited).toBe(false);
  });

  it("replaces anything shaped like a token, in the text, the suggestion and the explanation", async () => {
    await ensureDraft("N1", REF, "review");
    const token = "ghp_" + "a".repeat(30);
    const pat = "github_pat_" + "b".repeat(30);
    const [row] = await insertComments("N1", [
      {
        ...comment(`use ${token} here`),
        explanation: `see ${pat}`,
        suggestion: `const t = "${token}";`,
      },
    ]);
    expect(JSON.stringify(row)).not.toMatch(/ghp_a|github_pat_b/);
    expect(row.body).toBe("use [redacted] here");
    expect(row.suggestion).toBe('const t = "[redacted]";');
  });

  it("refuses an empty body and a body over the limit", async () => {
    await ensureDraft("N1", REF, "review");
    await expect(insertComments("N1", [comment("  ")])).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(
      insertComments("N1", [comment("x".repeat(60_001))]),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("returns the view with the rule, flags and derived marks", async () => {
    await ensureDraft("N1", REF, "review");
    await insertComments("N1", [
      {
        ...comment(),
        ruleTitle: "No any",
        ruleSetName: "TS",
        severity: "major",
      },
    ]);
    const view = await getDraft("N1", {
      headOid: "d".repeat(40),
      isAnchored: () => false,
    });
    expect(view?.comments[0]).toMatchObject({
      rule: { title: "No any", setName: "TS" },
      stale: true,
      notAnchored: true,
    });
    const fresh = await getDraft("N1", {
      headOid: OID,
      isAnchored: () => true,
    });
    expect(fresh?.comments[0]).toMatchObject({
      stale: false,
      notAnchored: false,
    });
  });
});

describe("version checks", () => {
  it("lets one of two concurrent updates win and reports a conflict for the other", async () => {
    await ensureDraft("N1", REF, "review");
    const [row] = await insertComments("N1", [comment()]);
    const results = await Promise.allSettled([
      updateCommentVersioned(db, row.id, row.version, { body: "first" }),
      updateCommentVersioned(db, row.id, row.version, { body: "second" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected");
    expect((lost as PromiseRejectedResult).reason).toMatchObject({
      code: "conflict",
    });
    const [after] = await db
      .select()
      .from(draftComments)
      .where(eq(draftComments.id, row.id));
    expect(after.version).toBe(row.version + 1);
  });

  it("reports not_found for a comment that is gone and conflict on the draft row", async () => {
    await expect(
      updateCommentVersioned(db, 999_999, 1, { body: "x" }),
    ).rejects.toMatchObject({ code: "not_found" });
    const draft = await ensureDraft("N1", REF, "review");
    await updateDraftVersioned(db, "N1", draft.version, { summary: "s" });
    await expect(
      updateDraftVersioned(db, "N1", draft.version, { summary: "t" }),
    ).rejects.toMatchObject({ code: "conflict" });
  });
});

describe("the activity log and the outcomes", () => {
  it("records an entry and refuses one that holds a token-shaped string", async () => {
    await recordActivity(db, {
      kind: "review_submitted",
      owner: "acme",
      repo: "web",
      number: 7,
      what: "Posted a review",
      where: "acme/web#7",
      source: "user",
      detail: { comments: 3, verdict: "COMMENT" },
    });
    const rows = await db.select().from(activityEntries);
    expect(rows).toHaveLength(1);
    expect(rows[0].detail).toEqual({ comments: 3, verdict: "COMMENT" });

    await expect(
      recordActivity(db, {
        kind: "clone",
        owner: "acme",
        repo: "web",
        what: "Cloned",
        where: "C:/repos",
        source: "user",
        detail: { note: "ghp_" + "a".repeat(30) },
      }),
    ).rejects.toThrow(/token/);
    expect(await db.select().from(activityEntries)).toHaveLength(1);
  });

  it("records an outcome without any comment text", async () => {
    await recordFindingOutcome(db, {
      owner: "acme",
      repo: "web",
      number: 7,
      ruleTitle: "No any",
      ruleSetName: "TS",
      severity: "major",
      outcome: "deleted",
      reason: "duplicate",
      edited: false,
    });
    const [row] = await db.select().from(findingOutcomes);
    expect(Object.keys(row)).not.toContain("body");
    expect(row.reason).toBe("duplicate");
  });
});

// ------------------------------------------------------------------ editing (feature 007, US2)

const anywhere = () => true;
const nowhere = () => false;

describe("editing a draft", () => {
  async function seeded() {
    const draft = await ensureDraft("N1", REF, "review");
    const [row] = await insertComments("N1", [
      {
        ...comment(),
        ruleTitle: "No any",
        ruleSetName: "TS",
        severity: "major",
        suggestion: "x",
      },
    ]);
    return { draft, row };
  }

  it("sets edited only when the text differs from what the AI wrote", async () => {
    const { row } = await seeded();
    const same = await editComment({
      id: row.id,
      expectedVersion: row.version,
      body: row.body,
    });
    expect(same.edited).toBe(false);
    const changed = await editComment({
      id: row.id,
      expectedVersion: same.version,
      body: "Better.",
    });
    expect(changed.edited).toBe(true);
    expect(changed.originalBody).toBe("Use a type.");
    const back = await editComment({
      id: row.id,
      expectedVersion: changed.version,
      body: "Use a type.",
    });
    expect(back.edited).toBe(false);
  });

  it("keeps the suggestion unless told to remove it, and refuses one on the left side", async () => {
    const { row } = await seeded();
    const kept = await editComment({
      id: row.id,
      expectedVersion: row.version,
      body: "B",
    });
    expect(kept.suggestion).toBe("x");
    const gone = await editComment({
      id: row.id,
      expectedVersion: kept.version,
      body: "B",
      suggestion: null,
    });
    expect(gone.suggestion).toBeNull();
    const left = (
      await insertComments("N1", [{ ...comment(), side: "LEFT" }])
    )[0];
    await expect(
      editComment({
        id: left.id,
        expectedVersion: left.version,
        body: "B",
        suggestion: "x",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("refuses empty text, text over the limit with its suggestion, and a stale version", async () => {
    const { row } = await seeded();
    await expect(
      editComment({ id: row.id, expectedVersion: row.version, body: " " }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      editComment({
        id: row.id,
        expectedVersion: row.version,
        body: "x".repeat(59_999),
        suggestion: "yy",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      editComment({ id: row.id, expectedVersion: row.version + 5, body: "ok" }),
    ).rejects.toMatchObject({ code: "conflict" });
  });

  it("deletes with a reason, writes the outcome for an AI finding, and a restore removes it", async () => {
    const { row } = await seeded();
    const gone = await deleteComment({
      id: row.id,
      expectedVersion: row.version,
      reason: "duplicate",
    });
    expect(gone).toMatchObject({ state: "deleted", deleteReason: "duplicate" });
    let outcomes = await db.select().from(findingOutcomes);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({
      outcome: "deleted",
      reason: "duplicate",
      ruleTitle: "No any",
      severity: "major",
    });
    expect(Object.keys(outcomes[0])).not.toContain("body");

    const back = await restoreComment({
      id: row.id,
      expectedVersion: gone.version,
    });
    expect(back).toMatchObject({
      state: "active",
      deleteReason: null,
      body: "Use a type.",
    });
    outcomes = await db.select().from(findingOutcomes);
    expect(outcomes).toHaveLength(0);
  });

  it("keeps the edit through a delete and a restore", async () => {
    const { row } = await seeded();
    const edited = await editComment({
      id: row.id,
      expectedVersion: row.version,
      body: "Mine now.",
    });
    const gone = await deleteComment({
      id: row.id,
      expectedVersion: edited.version,
    });
    const back = await restoreComment({
      id: row.id,
      expectedVersion: gone.version,
    });
    expect(back).toMatchObject({ body: "Mine now.", edited: true });
  });

  it("writes no outcome for my own comment, and `dismissed` on my own PR", async () => {
    await ensureDraft("N1", REF, "review");
    const [mine] = await insertComments("N1", [
      { ...comment(), source: "mine" },
    ]);
    await deleteComment({
      id: mine.id,
      expectedVersion: mine.version,
      reason: "wrong",
    });
    expect(await db.select().from(findingOutcomes)).toHaveLength(0);

    await ensureDraft("N2", { ...REF, number: 8 }, "self");
    const [ai] = await insertComments("N2", [comment()]);
    await deleteComment({
      id: ai.id,
      expectedVersion: ai.version,
      reason: "too_minor",
    });
    expect((await db.select().from(findingOutcomes))[0]).toMatchObject({
      outcome: "dismissed",
      reason: "too_minor",
    });
  });

  it("adds my own comment only where the diff has the line, and never a suggestion on the left", async () => {
    const placement = { path: "src/a.ts", side: "RIGHT" as const, line: 5 };
    const input = {
      nodeId: "N1",
      ref: REF,
      headOid: OID,
      placement,
      body: "Mine",
    };
    await expect(addMineComment(input, nowhere)).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(
      addMineComment(
        {
          ...input,
          placement: { ...placement, side: "LEFT" },
          suggestion: "x",
        },
        anywhere,
      ),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      addMineComment({ ...input, body: "  " }, anywhere),
    ).rejects.toMatchObject({ code: "invalid" });
    const row = await addMineComment({ ...input, suggestion: "y" }, anywhere);
    expect(row).toMatchObject({
      source: "mine",
      anchoredOid: OID,
      line: 5,
      suggestion: "y",
    });
    expect((await getDraft("N1"))?.mode).toBe("review");
  });

  it("moves a comment to another line of the current diff", async () => {
    const { row } = await seeded();
    const moved = await reanchorComment(
      {
        id: row.id,
        expectedVersion: row.version,
        headOid: "d".repeat(40),
        placement: { path: "src/a.ts", side: "RIGHT", line: 9 },
      },
      anywhere,
    );
    expect(moved).toMatchObject({ line: 9, anchoredOid: "d".repeat(40) });
    await expect(
      reanchorComment(
        {
          id: row.id,
          expectedVersion: moved.version,
          headOid: OID,
          placement: { path: "src/a.ts", side: "LEFT", line: 9 },
        },
        anywhere,
      ),
    ).rejects.toMatchObject({ code: "invalid" }); // it carries a suggestion
    await expect(
      reanchorComment(
        {
          id: row.id,
          expectedVersion: moved.version,
          headOid: OID,
          placement: { path: "src/a.ts", side: "RIGHT", line: 1 },
        },
        nowhere,
      ),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("saves the verdict and the summary with a version, and a self-review has no verdict", async () => {
    const { draft } = await seeded();
    const saved = await setDraftFields({
      nodeId: "N1",
      expectedVersion: draft.version,
      verdict: "APPROVE",
      summary: "Looks fine.",
    });
    expect(saved).toMatchObject({ verdict: "APPROVE", summary: "Looks fine." });
    await expect(
      setDraftFields({
        nodeId: "N1",
        expectedVersion: draft.version,
        summary: "x",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    const self = await ensureDraft("N2", { ...REF, number: 8 }, "self");
    await expect(
      setDraftFields({
        nodeId: "N2",
        expectedVersion: self.version,
        verdict: "COMMENT",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("refuses every change on a draft that is not open", async () => {
    const { row } = await seeded();
    await db
      .update(reviewDrafts)
      .set({ state: "closed_readonly", closedAt: new Date() })
      .where(eq(reviewDrafts.nodeId, "N1"));
    await expect(
      editComment({ id: row.id, expectedVersion: row.version, body: "x" }),
    ).rejects.toMatchObject({ code: "read_only" });
    await expect(
      deleteComment({ id: row.id, expectedVersion: row.version }),
    ).rejects.toMatchObject({ code: "read_only" });
    await expect(
      restoreComment({ id: row.id, expectedVersion: row.version }),
    ).rejects.toMatchObject({ code: "read_only" });
  });

  it("discarding records left_unposted for the AI findings that had no outcome, and keeps the deleted ones' rows", async () => {
    await ensureDraft("N1", REF, "review");
    const [a, b] = await insertComments("N1", [
      comment("one"),
      { ...comment("two"), line: 4 },
    ]);
    await deleteComment({
      id: b.id,
      expectedVersion: b.version,
      reason: "wrong",
    });
    await discardDraft("N1");
    expect(await getDraft("N1")).toBeNull();
    const outcomes = (await db.select().from(findingOutcomes))
      .map((o) => o.outcome)
      .sort();
    expect(outcomes).toEqual(["deleted", "left_unposted"]);
    expect(a.id).toBeGreaterThan(0);
  });

  it("starting the AI part over removes unedited and deleted AI comments, as replaced", async () => {
    await ensureDraft("N1", REF, "review");
    const [ai1, ai2, mine] = await insertComments("N1", [
      comment("ai one"),
      { ...comment("ai two"), line: 4 },
      { ...comment("mine"), source: "mine", line: 5 },
    ]);
    await editComment({
      id: ai2.id,
      expectedVersion: ai2.version,
      body: "ai two, edited",
    });
    const removed = await removeEarlierAiComments("N1");
    expect(removed).toBe(1);
    const left = (await getDraft("N1"))?.comments.map((c) => c.id);
    expect(left).toEqual([ai2.id, mine.id]);
    expect((await db.select().from(findingOutcomes))[0]).toMatchObject({
      outcome: "replaced",
      commentId: ai1.id,
    });
  });
});
