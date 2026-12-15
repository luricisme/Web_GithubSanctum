import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anchorsFromFiles } from "@/lib/ai/anchor";
import { getDb } from "@/server/db/client";
import {
  activityEntries,
  findingOutcomes,
  reviewDrafts,
  reviewRuns,
} from "@/server/db/schema";
import { GithubError } from "@/server/github";
import { deleteComment } from "@/server/review/edit";
import type { Live } from "@/server/review/live";
import {
  prepareSubmit,
  reconcileSubmit,
  submitReview,
  type SubmitDeps,
} from "@/server/review/submit";
import {
  ensureDraft,
  getDraft,
  getDraftRow,
  insertComments,
} from "@/server/review/store";

// The submit pipeline with a fake GitHub (specs/007-ai-review-line-comments/contracts/github-review-
// operations.md): success, every refusal that sends nothing, every failure that keeps the draft, and the
// unknown outcome that is settled before another submit.

const db = getDb();
const NODE = "PR_shop_7";
const REF = { owner: "acme-co", repo: "shop", number: 7 };
const HEAD = "a".repeat(40);
const NEWER = "b".repeat(40);
const T0 = new Date("2026-12-14T10:00:00Z");
const URL_OK = "https://github.com/acme-co/shop/pull/7#pullrequestreview-77";

const anchors = anchorsFromFiles([
  {
    path: "src/a.ts",
    previousPath: null,
    changeType: "modified",
    patch: "@@ -1,3 +1,4 @@\n a\n-b\n+B\n+C\n c",
  },
]);

const open = (over: Partial<Extract<Live, { kind: "open" }>> = {}): Live => ({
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
  ...over,
});

type Calls = { create: unknown[]; deletes: number[]; find: unknown[] };
function deps(over: Partial<SubmitDeps> = {}): SubmitDeps & { calls: Calls } {
  const calls: Calls = { create: [], deletes: [], find: [] };
  return {
    calls,
    now: () => T0,
    readLive: async () => open(),
    readPending: async () => null,
    deletePending: async (_ref, id) => void calls.deletes.push(id),
    createReview: async (_ref, input) => {
      calls.create.push(input);
      return { id: 77, url: URL_OK };
    },
    findSubmitted: async (_ref, _viewer, match) => {
      calls.find.push(match);
      return null;
    },
    ...over,
  };
}

const reset = async () => {
  await db.execute(sql`delete from review_drafts`);
  await db.execute(sql`delete from review_runs`);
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

async function draftWithComments(mode: "review" | "self" = "review") {
  await ensureDraft(NODE, REF, mode);
  const [run] = await db
    .insert(reviewRuns)
    .values({
      nodeId: NODE,
      owner: REF.owner,
      repo: REF.repo,
      number: 7,
      mode,
      model: "model-x",
      headOid: HEAD,
      baseOid: HEAD,
      cliVersion: "1.2.3",
      cliPath: "C:/copilot.exe",
    })
    .returning();
  const rows = await insertComments(NODE, [
    {
      source: "ai",
      runId: run.id,
      path: "src/a.ts",
      side: "RIGHT",
      line: 2,
      anchoredOid: HEAD,
      severity: "major",
      ruleTitle: "No any",
      ruleSetName: "TS",
      body: "Use a type.",
      suggestion: "const a = 1;",
    },
    {
      source: "mine",
      path: "src/a.ts",
      side: "RIGHT",
      line: 3,
      startLine: 2,
      anchoredOid: HEAD,
      body: "Group these.",
    },
  ]);
  return { run, rows, draft: (await getDraftRow(NODE))! };
}

const submit = (
  d: ReturnType<typeof deps>,
  version: number,
  over: Record<string, unknown> = {},
) =>
  submitReview(
    {
      nodeId: NODE,
      headOid: HEAD,
      verdict: "REQUEST_CHANGES",
      summary: "Two things.",
      expectedVersion: version,
      ...over,
    } as Parameters<typeof submitReview>[0],
    d,
    db,
  );

describe("a successful submit", () => {
  it("sends one review with the exact text, then marks the draft submitted and records everything", async () => {
    const { draft, run } = await draftWithComments();
    const d = deps();
    const result = await submit(d, draft.version);
    expect(result).toEqual({ ok: true, url: URL_OK });
    expect(d.calls.create).toHaveLength(1);
    expect(d.calls.create[0]).toEqual({
      commitId: HEAD,
      event: "REQUEST_CHANGES",
      body: "Two things.",
      comments: [
        {
          path: "src/a.ts",
          body: "Use a type.\n\n```suggestion\nconst a = 1;\n```",
          line: 2,
          side: "RIGHT",
        },
        {
          path: "src/a.ts",
          body: "Group these.",
          line: 3,
          side: "RIGHT",
          startLine: 2,
        },
      ],
    });
    const after = await getDraft(NODE);
    expect(after).toMatchObject({
      state: "submitted",
      verdict: "REQUEST_CHANGES",
      summary: "Two things.",
      submittedUrl: URL_OK,
      submitState: "idle",
    });

    const outcomes = await db.select().from(findingOutcomes);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({
      outcome: "posted",
      ruleTitle: "No any",
      severity: "major",
      runId: run.id,
    });
    expect(Object.keys(outcomes[0])).not.toContain("body");

    const [entry] = await db.select().from(activityEntries);
    expect(entry).toMatchObject({
      kind: "review_submitted",
      owner: "acme-co",
      number: 7,
      whereText: URL_OK,
    });
    expect(entry.detail).toMatchObject({
      verdict: "REQUEST_CHANGES",
      comments: { ai: 1, mine: 1, github_pending: 0 },
      replacedPending: false,
      url: URL_OK,
      headOid: HEAD,
      model: "model-x",
      cliVersion: "1.2.3",
      cliPath: "C:/copilot.exe",
    });
    expect(entry.source).toBe(`run ${run.id}, model-x`);
  });

  it("leaves deleted comments out and keeps their `deleted` outcome as it is", async () => {
    const { draft, rows } = await draftWithComments();
    const gone = await deleteComment({
      id: rows[0].id,
      expectedVersion: rows[0].version,
      reason: "duplicate",
    });
    expect(gone.state).toBe("deleted");
    const d = deps();
    const fresh = (await getDraftRow(NODE))!;
    expect(draft.version).toBe(fresh.version);
    await submit(d, fresh.version, { verdict: "COMMENT" });
    expect(
      (d.calls.create[0] as { comments: unknown[] }).comments,
    ).toHaveLength(1);
    expect(
      (await db.select().from(findingOutcomes)).map((o) => o.outcome),
    ).toEqual(["deleted"]);
  });

  it("allows only Approve for an empty draft", async () => {
    const draft = await ensureDraft(NODE, REF, "review");
    const d = deps();
    expect(
      await submit(d, draft.version, { verdict: "COMMENT", summary: "" }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(
      await submit(d, draft.version, { verdict: "APPROVE", summary: "" }),
    ).toEqual({ ok: true, url: URL_OK });
    expect((d.calls.create[0] as { comments: unknown[] }).comments).toEqual([]);
  });
});

describe("what sends nothing", () => {
  it("a head that moved returns a fresh preview and sends nothing", async () => {
    const { draft } = await draftWithComments();
    const d = deps({
      readLive: async () =>
        open({
          target: {
            ...(open().kind === "open"
              ? (open() as Extract<Live, { kind: "open" }>).target
              : ({} as never)),
            headOid: NEWER,
          },
        }),
    });
    const result = await submit(d, draft.version);
    expect(result).toMatchObject({ ok: false, code: "head_moved" });
    expect(
      (result as { preview?: { headOid: string; stale: boolean } }).preview,
    ).toMatchObject({ headOid: NEWER, stale: true });
    expect(d.calls.create).toHaveLength(0);
    expect((await getDraftRow(NODE))?.submitState).toBe("idle");
  });

  it("a comment whose line left the diff blocks the submit and names it", async () => {
    const { draft, rows } = await draftWithComments();
    const d = deps({
      readLive: async () =>
        open({
          anchors: anchorsFromFiles([
            {
              path: "src/a.ts",
              previousPath: null,
              changeType: "modified",
              patch: "@@ -1 +1 @@\n x",
            },
          ]),
        }),
    });
    const result = await submit(d, draft.version);
    expect(result).toMatchObject({ ok: false, code: "blocked" });
    expect(
      (
        result as { blocked: { commentId: number; reason: string }[] }
      ).blocked.map((b) => [b.commentId, b.reason]),
    ).toEqual(rows.map((r) => [r.id, "not_anchored"]));
    expect(d.calls.create).toHaveLength(0);
  });

  it("an ended PR keeps the unsent comments read-only and sends nothing", async () => {
    const { draft } = await draftWithComments();
    const d = deps({
      readLive: async () => ({ kind: "ended", state: "merged" }),
    });
    expect(await submit(d, draft.version)).toMatchObject({
      ok: false,
      code: "pr_ended",
    });
    expect((await getDraft(NODE))?.state).toBe("closed_readonly");
    expect(d.calls.create).toHaveLength(0);
    const prep = await prepareSubmit(NODE, d, db);
    expect(prep).toMatchObject({ ok: false, code: "read_only" });
  });

  it("a self-review is never submittable, a stale version conflicts, and a closed draft is read-only", async () => {
    await draftWithComments("self");
    const d = deps();
    const self = (await getDraftRow(NODE))!;
    expect(await submit(d, self.version)).toMatchObject({
      ok: false,
      code: "not_submittable",
    });
    expect(await prepareSubmit(NODE, d, db)).toMatchObject({
      ok: false,
      code: "not_submittable",
    });
    await reset();
    const { draft } = await draftWithComments();
    expect(await submit(d, draft.version + 3)).toMatchObject({
      ok: false,
      code: "conflict",
    });
    expect(d.calls.create).toHaveLength(0);
  });
});

describe("what keeps the draft", () => {
  it.each([
    "review_rejected",
    "rate_limited",
    "access_denied",
    "token_rejected",
    "github_unavailable",
  ] as const)(
    "%s leaves the draft open and unchanged, and Submit usable again",
    async (code) => {
      const { draft } = await draftWithComments();
      const d = deps({
        createReview: async () => {
          throw new GithubError(code);
        },
      });
      const result = await submit(d, draft.version);
      expect(result).toMatchObject({ ok: false, code });
      const row = (await getDraftRow(NODE))!;
      expect(row).toMatchObject({ state: "open", submitState: "idle" });
      expect(await db.select().from(findingOutcomes)).toHaveLength(0);
      expect(await db.select().from(activityEntries)).toHaveLength(0);
      expect((await getDraft(NODE))?.comments).toHaveLength(2);
    },
  );

  it("an unknown outcome stays unknown and blocks another submit and a prepare", async () => {
    const { draft } = await draftWithComments();
    const d = deps({
      createReview: async () => {
        throw new GithubError("outcome_unknown");
      },
    });
    expect(await submit(d, draft.version)).toMatchObject({
      ok: false,
      code: "outcome_unknown",
    });
    const row = (await getDraftRow(NODE))!;
    expect(row).toMatchObject({
      state: "open",
      submitState: "unknown",
      submitHeadOid: HEAD,
      submitCommentCount: 2,
    });
    expect(await submit(deps(), row.version)).toMatchObject({
      ok: false,
      code: "submit_pending",
    });
    expect(await prepareSubmit(NODE, deps(), db)).toMatchObject({
      ok: false,
      code: "submit_pending",
    });
  });
});

describe("settling an unknown outcome", () => {
  async function unknownDraft() {
    const { draft } = await draftWithComments();
    await submit(
      deps({
        createReview: async () => {
          throw new GithubError("outcome_unknown");
        },
      }),
      draft.version,
    );
  }

  it("finds the review GitHub took, records it once and frees the draft as submitted", async () => {
    await unknownDraft();
    const d = deps({
      findSubmitted: async (_r, _v, match) => {
        d.calls.find.push(match);
        return { id: 77, url: URL_OK };
      },
    });
    const result = await reconcileSubmit(NODE, d, db);
    expect(result).toEqual({ state: "idle", url: URL_OK });
    expect(d.calls.find[0]).toMatchObject({ commitId: HEAD, commentCount: 2 });
    expect(await getDraft(NODE)).toMatchObject({
      state: "submitted",
      submittedUrl: URL_OK,
    });
    expect(await db.select().from(activityEntries)).toHaveLength(1);
    expect(d.calls.create).toHaveLength(0);
  });

  it("keeps waiting inside the window, then frees Submit when GitHub shows nothing", async () => {
    await unknownDraft();
    const soon = deps({ now: () => new Date(T0.getTime() + 5_000) });
    expect(await reconcileSubmit(NODE, soon, db)).toEqual({
      state: "unknown",
      url: null,
    });
    expect((await getDraftRow(NODE))?.submitState).toBe("unknown");
    const later = deps({ now: () => new Date(T0.getTime() + 60_000) });
    expect(await reconcileSubmit(NODE, later, db)).toEqual({
      state: "idle",
      url: null,
    });
    expect(await getDraft(NODE)).toMatchObject({
      state: "open",
      submitState: "idle",
    });
  });

  it("reads a `sending` row nobody owns as unknown, after five minutes", async () => {
    const { draft } = await draftWithComments();
    await db
      .update(reviewDrafts)
      .set({
        submitState: "sending",
        submitStartedAt: T0,
        submitHeadOid: HEAD,
        submitCommentCount: 2,
      })
      .where(eq(reviewDrafts.nodeId, NODE));
    expect(draft.nodeId).toBe(NODE);
    const d = deps({ now: () => new Date(T0.getTime() + 10 * 60_000) });
    expect(await reconcileSubmit(NODE, d, db)).toEqual({
      state: "idle",
      url: null,
    });
  });
});

describe("two submits at once", () => {
  it("send one request", async () => {
    const { draft } = await draftWithComments();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const d = deps({
      createReview: async (_r, input) => {
        d.calls.create.push(input);
        await gate;
        return { id: 77, url: URL_OK };
      },
    });
    const first = submit(d, draft.version);
    // wait until the first has reached GitHub, then try again
    for (let i = 0; i < 100 && d.calls.create.length === 0; i += 1)
      await new Promise((r) => setTimeout(r, 20));
    const second = await submit(d, draft.version);
    expect(second).toMatchObject({ ok: false, code: "submit_pending" });
    release();
    expect(await first).toEqual({ ok: true, url: URL_OK });
    expect(d.calls.create).toHaveLength(1);
  });
});
