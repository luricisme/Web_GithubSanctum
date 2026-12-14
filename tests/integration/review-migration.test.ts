import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";

// Feature 007: the five review tables, as documented in
// specs/007-ai-review-line-comments/data-model.md.
const db = getDb();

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

const OID = "a".repeat(40);

async function draft(mode = "review") {
  await db.execute(
    sql`insert into review_drafts (node_id, owner, repo, number, mode) values ('N1', 'acme', 'web', 1, ${mode})`,
  );
}

async function comment(fields: Record<string, unknown> = {}) {
  const row: Record<string, unknown> = {
    source: "ai",
    path: "src/a.ts",
    side: "RIGHT",
    line: 3,
    body: "text",
    ...fields,
  };
  return db.execute(
    sql`insert into draft_comments (node_id, source, path, side, line, start_line, anchored_oid, body, suggestion, state, delete_reason, severity, github_comment_id, github_flag)
        values ('N1', ${row.source as string}, ${row.path as string}, ${row.side as string}, ${row.line as number},
                ${(row.startLine as number | null) ?? null}, ${OID}, ${row.body as string}, ${(row.suggestion as string | null) ?? null},
                ${(row.state as string) ?? "active"}, ${(row.deleteReason as string | null) ?? null},
                ${(row.severity as string | null) ?? null}, ${(row.githubCommentId as string | null) ?? null},
                ${(row.githubFlag as string | null) ?? null})
        returning id`,
  );
}

it("migrating twice changes nothing and the five tables exist", async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  const rows = await db.execute(
    sql`select table_name from information_schema.tables
        where table_schema = 'public'
          and table_name in ('review_drafts','draft_comments','review_runs','finding_outcomes','activity_entries')`,
  );
  expect(rows).toHaveLength(5);
});

it("refuses a self draft with a verdict, and a closed draft without a time", async () => {
  await expect(
    db.execute(
      sql`insert into review_drafts (node_id, owner, repo, number, mode, verdict) values ('S', 'a', 'b', 1, 'self', 'COMMENT')`,
    ),
  ).rejects.toThrow();
  await expect(
    db.execute(
      sql`insert into review_drafts (node_id, owner, repo, number, mode, state) values ('C', 'a', 'b', 1, 'review', 'closed_readonly')`,
    ),
  ).rejects.toThrow();
  await expect(
    db.execute(
      sql`insert into review_drafts (node_id, owner, repo, number, mode, state) values ('D', 'a', 'b', 1, 'review', 'submitted')`,
    ),
  ).rejects.toThrow();
  await expect(
    db.execute(
      sql`insert into review_drafts (node_id, owner, repo, number, mode, verdict) values ('V', 'a', 'b', 1, 'review', 'SHRUG')`,
    ),
  ).rejects.toThrow();
});

it("refuses a bad comment row for every constraint of the data model", async () => {
  await draft();
  await expect(comment({ source: "robot" })).rejects.toThrow();
  await expect(comment({ side: "MIDDLE" })).rejects.toThrow();
  await expect(comment({ line: 0 })).rejects.toThrow();
  await expect(comment({ startLine: 9, line: 3 })).rejects.toThrow();
  await expect(comment({ severity: "critical" })).rejects.toThrow();
  await expect(comment({ body: "" })).rejects.toThrow();
  await expect(comment({ body: "x".repeat(60_001) })).rejects.toThrow();
  // a suggestion only on the right side
  await expect(comment({ side: "LEFT", suggestion: "x" })).rejects.toThrow();
  // a reason only on a deleted comment, and only one of the four
  await expect(comment({ deleteReason: "wrong" })).rejects.toThrow();
  await expect(
    comment({ state: "deleted", deleteReason: "because" }),
  ).rejects.toThrow();
  await expect(comment({ githubFlag: "odd" })).rejects.toThrow();
  // and the good ones are accepted
  await comment({ suggestion: "y", startLine: 2 });
  await comment({ state: "deleted", deleteReason: "duplicate" });
});

it("keeps one imported GitHub comment once per draft", async () => {
  await draft();
  await comment({ source: "github_pending", githubCommentId: "G1" });
  await expect(
    comment({ source: "github_pending", githubCommentId: "G1" }),
  ).rejects.toThrow();
  await comment({ source: "mine" });
  await comment({ source: "mine" });
});

it("cascades a draft delete to its comments and keeps the run when a comment goes", async () => {
  await draft();
  const [run] = await db.execute(
    sql`insert into review_runs (node_id, owner, repo, number, mode, model, head_oid, base_oid)
        values ('N1', 'acme', 'web', 1, 'review', 'm', ${OID}, ${OID}) returning id`,
  );
  await db.execute(
    sql`insert into draft_comments (node_id, source, run_id, path, side, line, anchored_oid, body)
        values ('N1', 'ai', ${run.id}, 'a', 'RIGHT', 1, ${OID}, 't')`,
  );
  await db.execute(sql`delete from review_runs where id = ${run.id}`);
  const [kept] = await db.execute(sql`select run_id from draft_comments`);
  expect(kept.run_id).toBeNull();
  await db.execute(sql`delete from review_drafts where node_id = 'N1'`);
  expect(await db.execute(sql`select 1 from draft_comments`)).toHaveLength(0);
});

it("has no foreign key from the runs, outcomes or activity tables to any PR table", async () => {
  const rows = await db.execute(
    sql`select conrelid::regclass::text as t, confrelid::regclass::text as f
        from pg_constraint
        where contype = 'f'
          and conrelid::regclass::text in ('review_runs','finding_outcomes','activity_entries','review_drafts')`,
  );
  expect(rows).toHaveLength(0);
});

it("refuses a run, an outcome or an activity entry outside the closed lists", async () => {
  await expect(
    db.execute(
      sql`insert into review_runs (node_id, owner, repo, number, mode, model, head_oid, base_oid, status)
          values ('N', 'a', 'b', 1, 'review', 'm', ${OID}, ${OID}, 'weird')`,
    ),
  ).rejects.toThrow();
  await expect(
    db.execute(
      sql`insert into finding_outcomes (owner, repo, number, outcome) values ('a', 'b', 1, 'maybe')`,
    ),
  ).rejects.toThrow();
  await expect(
    db.execute(
      sql`insert into activity_entries (kind, owner, repo, what, where_text, source) values ('push', 'a', 'b', 'w', 'x', 'y')`,
    ),
  ).rejects.toThrow();
  await db.execute(
    sql`insert into activity_entries (kind, owner, repo, what, where_text, source) values ('clone', 'a', 'b', 'w', 'x', 'y')`,
  );
});
