import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FixProposal } from "@/lib/ai/output-schema";
import type { PrDetailResult } from "@/server/github";
import { GithubError } from "@/server/github";
import { getDb } from "@/server/db/client";
import {
  activityEntries,
  prDoneItems,
  resolvePushes,
  resolveReplies,
} from "@/server/db/schema";
import {
  listReplies,
  originalsOf,
  prepareReplies,
  saveReplyDraft,
  sendReplies,
  settleSending,
  type ReplyDeps,
} from "@/server/resolve/replies";
import {
  insertProposals,
  insertPush,
  insertRun,
  transition,
} from "@/server/resolve/store";

// The reply ledger (specs/009-resolve-comments-flow/contracts/github-writes.md): drafts, one confirm, per-item
// failure, never twice, and an unknown outcome settled by reading GitHub. GitHub is replaced by a recorder.

const db = getDb();
const NODE = "PR_replies_test";
const PR_NODE = "PR_kwDOreplies";
const REF = { owner: "octo", repo: "world", number: 7 };
const OID = "a".repeat(40);
const iso = "2026-12-01T10:00:00Z";
const url = "https://github.com/octo/world/pull/7#x";

type Calls = string[];
let calls: Calls;
let posts: { kind: string; id: string; body: string }[];
let detail: { threads: unknown[]; timeline: unknown[]; viewerLogin: string };

const openDetail = (): PrDetailResult =>
  ({ kind: "open", partial: [], detail }) as unknown as PrDetailResult;

function deps(over: Partial<ReplyDeps> = {}): ReplyDeps {
  return {
    now: () => new Date(),
    replyToThread: async (id, body) => {
      calls.push(`reply ${id}`);
      posts.push({ kind: "thread", id, body });
      return { commentId: `C_${calls.length}` };
    },
    resolveThread: async (id) => void calls.push(`resolve ${id}`),
    addPrComment: async (id, body) => {
      calls.push(`comment ${id}`);
      posts.push({ kind: "general", id, body });
      return { commentId: `G_${calls.length}` };
    },
    fetchDetail: async () => openDetail(),
    ...over,
  };
}

async function proposal(
  ref: string,
  kind: "thread" | "general" | "finding",
  over: Partial<FixProposal> = {},
) {
  const run = await insertRun(db, {
    status: "done",
    nodeId: NODE,
    owner: "octo",
    repo: "world",
    number: 7,
    kind: "resolve",
    model: "m",
    ruleSetIds: [],
    noRules: true,
    instruction: null,
    headOid: OID,
    baseOid: "b".repeat(40),
    targetCount: 1,
    startedAt: new Date(),
  });
  const p: FixProposal = {
    ref,
    explanation: "x",
    reply: "Renamed it.",
    noChange: false,
    changes: [],
    ...over,
  };
  const [row] = await insertProposals(
    db,
    run,
    [
      {
        proposal: p,
        targetKind: kind,
        targetPath: kind === "general" ? null : "src/a.js",
        targetLine: 3,
        diff: p.noChange ? "" : "diff",
        edits: [],
      },
    ],
    new Date(),
  );
  return row;
}
async function pushed(ids: number[]) {
  const push = await insertPush(
    db,
    {
      nodeId: NODE,
      owner: "octo",
      repo: "world",
      number: 7,
      commitOid: "abcdef1234567890".repeat(2).slice(0, 40),
      pushedOid: "abcdef1234567890".repeat(2).slice(0, 40),
      branch: "feat",
      message: "m",
      outcome: "pushed",
      proposalIds: ids,
    },
    new Date(),
  );
  for (const id of ids) {
    await transition(db, id, "approved", { approvedSeq: id });
    await transition(db, id, "applied");
    await transition(db, id, "pushed", { pushId: push.id });
  }
  return push;
}
const prep = async (alsoResolveDefault = false) => {
  const pushes = new Map(
    (
      await db
        .select()
        .from(resolvePushes)
        .where(eq(resolvePushes.nodeId, NODE))
    ).map((p) => [p.id, p]),
  );
  return prepareReplies(
    db,
    {
      nodeId: NODE,
      alsoResolveDefault,
      pushes,
      originals: originalsOf(detail.timeline as never),
      commitUrl: (oid) => `https://github.com/octo/world/commit/${oid}`,
    },
    new Date(),
  );
};

const clean = async () => {
  await db.execute(sql`delete from resolve_replies where node_id = ${NODE}`);
  await db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);
  await db.execute(sql`delete from resolve_pushes where node_id = ${NODE}`);
  await db.execute(sql`delete from pr_done_items where node_id = ${NODE}`);
  await db.delete(activityEntries).where(eq(activityEntries.owner, "octo"));
};
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(async () => {
  await clean();
  calls = [];
  posts = [];
  detail = {
    viewerLogin: "me",
    threads: [
      { id: "T1", isResolved: false, comments: [] },
      { id: "T2", isResolved: true, comments: [] },
    ],
    timeline: [
      {
        kind: "comment",
        id: "C1",
        author: "reviewer-b",
        createdAt: iso,
        body: "Add a test.",
        bodyTruncated: false,
        url,
      },
    ],
  };
});
afterAll(async () => {
  await clean();
  await db.$client.end();
});

describe("prepareReplies", () => {
  it("drafts a reply per handled comment: the commit link for a change, the explanation for no change, a quote for a general comment", async () => {
    const t1 = await proposal("thread:T1", "thread");
    const t2 = await proposal("thread:T3", "thread", {
      noChange: true,
      reply: "This is intended.",
    });
    const g1 = await proposal("comment:C1", "general");
    const f1 = await proposal("finding:9", "finding");
    await pushed([t1.id, g1.id, f1.id]);
    await transition(db, t2.id, "approved", { approvedSeq: 9 });
    const replies = await prep(true);
    expect(
      replies.map((r) => [r.targetId, r.targetKind, r.alsoResolve, r.noChange]),
    ).toEqual([
      ["T1", "thread", true, false],
      ["T3", "thread", false, true], // a no-change reply is never pre-ticked
      ["C1", "general", false, false],
    ]);
    expect(replies[0].body).toMatch(
      /^Renamed it\.\n\nFixed in abcdef1: https:\/\/github\.com\/octo\/world\/commit\/abcdef/,
    );
    expect(replies[1].body).toBe("This is intended.");
    expect(
      replies[2].body.startsWith("> Add a test.\n\n@reviewer-b Renamed it."),
    ).toBe(true);
    expect(replies.some((r) => r.targetId === "9")).toBe(false); // findings get no reply
  });

  it("leaves an edited draft alone when asked again and lets me edit, untick and skip", async () => {
    const t1 = await proposal("thread:T1", "thread");
    await pushed([t1.id]);
    const [first] = await prep(true);
    expect(
      await saveReplyDraft(
        db,
        NODE,
        { replyId: first.id, body: "My own words.", alsoResolve: false },
        new Date(),
      ),
    ).toBe(true);
    expect(
      await saveReplyDraft(
        db,
        NODE,
        { replyId: first.id, body: "   " },
        new Date(),
      ),
    ).toBe(false);
    const [again] = await prep(true);
    expect(again).toMatchObject({
      id: first.id,
      body: "My own words.",
      alsoResolve: false,
    });
    await saveReplyDraft(
      db,
      NODE,
      { replyId: first.id, skip: true },
      new Date(),
    );
    expect((await listReplies(db, NODE))[0].state).toBe("skipped");
  });
});

describe("sendReplies", () => {
  it("sends exactly the rows named, in order, with the resolves I ticked, and marks a general comment done", async () => {
    const t1 = await proposal("thread:T1", "thread");
    const g1 = await proposal("comment:C1", "general");
    const t3 = await proposal("thread:T3", "thread");
    await pushed([t1.id, g1.id, t3.id]);
    const rows = await prep(true);
    const results = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [rows[0].id, rows[1].id],
        source: "user",
      },
      deps(),
    );
    expect(calls).toEqual(["reply T1", "resolve T1", `comment ${PR_NODE}`]);
    expect(results).toEqual([
      { id: rows[0].id, state: "sent", resolveState: "done", error: null },
      { id: rows[1].id, state: "sent", resolveState: "none", error: null },
    ]);
    const done = await db
      .select()
      .from(prDoneItems)
      .where(eq(prDoneItems.nodeId, NODE));
    expect(done.map((d) => d.itemId)).toEqual(["C1"]);
    const kinds = (
      await db
        .select()
        .from(activityEntries)
        .where(eq(activityEntries.owner, "octo"))
    )
      .map((e) => e.kind)
      .sort();
    expect(kinds).toEqual(["pr_comment", "thread_reply", "thread_resolved"]);
    // the third row was not named, so it was not sent
    expect((await listReplies(db, NODE))[2].state).toBe("draft");
    expect(posts.every((p) => !/co-authored|generated/i.test(p.body))).toBe(
      true,
    );
  });

  it("never sends a sent row again, even when asked twice", async () => {
    const t1 = await proposal("thread:T1", "thread");
    await pushed([t1.id]);
    const [row] = await prep(false);
    await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [row.id],
        source: "user",
      },
      deps(),
    );
    await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [row.id],
        source: "user",
      },
      deps(),
    );
    expect(calls).toEqual(["reply T1"]);
  });

  it("names a failed reply, still sends the others, and a retry sends only the failed one", async () => {
    const t1 = await proposal("thread:T1", "thread");
    const g1 = await proposal("comment:C1", "general");
    await pushed([t1.id, g1.id]);
    const rows = await prep(false);
    let fail = true;
    const flaky = deps({
      replyToThread: async (id, body) => {
        if (fail) throw new GithubError("access_denied");
        calls.push(`reply ${id}`);
        posts.push({ kind: "thread", id, body });
        return { commentId: "C_ok" };
      },
    });
    const first = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: rows.map((r) => r.id),
        source: "user",
      },
      flaky,
    );
    expect(first.map((r) => [r.state, r.error])).toEqual([
      ["failed", "access_denied"],
      ["sent", null],
    ]);
    fail = false;
    const retry = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: rows.map((r) => r.id),
        source: "user",
      },
      flaky,
    );
    expect(retry.map((r) => [r.id, r.state])).toEqual([[rows[0].id, "sent"]]);
    expect(calls.filter((c) => c.startsWith("comment"))).toHaveLength(1);
  });

  it("skips the resolve of a thread that is already resolved, and keeps the reply sent", async () => {
    const t2 = await proposal("thread:T2", "thread");
    await pushed([t2.id]);
    const [row] = await prep(true);
    const [result] = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [row.id],
        source: "user",
      },
      deps(),
    );
    expect(result).toMatchObject({ state: "sent", resolveState: "skipped" });
    expect(calls).toEqual(["reply T2"]);
  });

  it("retries only the resolve when the reply went out and the resolve failed", async () => {
    const t1 = await proposal("thread:T1", "thread");
    await pushed([t1.id]);
    const [row] = await prep(true);
    let failResolve = true;
    const d = deps({
      resolveThread: async (id) => {
        if (failResolve) throw new GithubError("access_denied");
        calls.push(`resolve ${id}`);
      },
    });
    const first = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [row.id],
        source: "user",
      },
      d,
    );
    expect(first[0]).toMatchObject({
      state: "sent",
      resolveState: "failed",
      error: "access_denied",
    });
    failResolve = false;
    const second = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [row.id],
        source: "user",
      },
      d,
    );
    expect(second[0]).toMatchObject({ state: "sent", resolveState: "done" });
    expect(calls).toEqual(["reply T1", "resolve T1"]);
  });
});

describe("an outcome that is not known", () => {
  it("is settled by reading GitHub: found means sent with no second post", async () => {
    const t1 = await proposal("thread:T1", "thread");
    await pushed([t1.id]);
    const [row] = await prep(false);
    const lost = deps({
      replyToThread: async (id, body) => {
        posts.push({ kind: "thread", id, body });
        detail.threads = [
          {
            id: "T1",
            isResolved: false,
            comments: [
              {
                id: "C_found",
                author: "me",
                createdAt: new Date().toISOString(),
                body: row.body,
              },
            ],
          },
        ];
        throw new GithubError("outcome_unknown");
      },
    });
    const [result] = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [row.id],
        source: "user",
      },
      lost,
    );
    expect(result).toMatchObject({ state: "sent", error: null });
    expect(posts).toHaveLength(1);
    const [stored] = await db
      .select()
      .from(resolveReplies)
      .where(eq(resolveReplies.id, row.id));
    expect(stored.githubCommentId).toBe("C_found");
  });

  it("goes back to a draft when GitHub does not have it, and a second send then posts once", async () => {
    const t1 = await proposal("thread:T1", "thread");
    await pushed([t1.id]);
    const [row] = await prep(false);
    let drop = true;
    const d = deps({
      replyToThread: async (id, body) => {
        if (drop) throw new GithubError("outcome_unknown");
        posts.push({ kind: "thread", id, body });
        return { commentId: "C_ok" };
      },
    });
    const [first] = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [row.id],
        source: "user",
      },
      d,
    );
    expect(first).toMatchObject({ state: "draft", error: "outcome_unknown" });
    drop = false;
    const [second] = await sendReplies(
      db,
      {
        nodeId: NODE,
        ref: REF,
        prNodeId: PR_NODE,
        ids: [row.id],
        source: "user",
      },
      d,
    );
    expect(second.state).toBe("sent");
    expect(posts).toHaveLength(1);
  });

  it("settles a row found `sending` after a crash, by reading GitHub", async () => {
    const t1 = await proposal("thread:T1", "thread");
    await pushed([t1.id]);
    const [row] = await prep(false);
    await db
      .update(resolveReplies)
      .set({ state: "sending", sendingAt: new Date() })
      .where(eq(resolveReplies.id, row.id));
    detail.threads = [
      {
        id: "T1",
        isResolved: false,
        comments: [
          {
            id: "C_found",
            author: "ME",
            createdAt: new Date().toISOString(),
            body: ` ${row.body} `,
          },
        ],
      },
    ];
    await settleSending(db, NODE, REF, deps());
    expect((await listReplies(db, NODE))[0].state).toBe("sent");
    expect(posts).toHaveLength(0);
  });

  it("stays `sending` when GitHub cannot be reached to check", async () => {
    const t1 = await proposal("thread:T1", "thread");
    await pushed([t1.id]);
    const [row] = await prep(false);
    await db
      .update(resolveReplies)
      .set({ state: "sending", sendingAt: new Date() })
      .where(eq(resolveReplies.id, row.id));
    await settleSending(
      db,
      NODE,
      REF,
      deps({
        fetchDetail: async () => {
          throw new GithubError("network");
        },
      }),
    );
    expect((await listReplies(db, NODE))[0].state).toBe("sending");
  });
});
