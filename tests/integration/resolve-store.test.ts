import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { FixProposal } from "@/lib/ai/output-schema";
import { getDb } from "@/server/db/client";
import {
  deleteAllForPr,
  insertProposals,
  insertPush,
  insertRun,
  liveProposals,
  nextApprovalSeq,
  patchRun,
  runningRunId,
  sweepInterrupted,
  transition,
} from "@/server/resolve/store";

const db = getDb();
const OID = "a".repeat(40);
const NODE = "PR_store_test";

const clean = async () => {
  await db.execute(sql`delete from resolve_replies where node_id = ${NODE}`);
  await db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);
  await db.execute(sql`delete from resolve_pushes where node_id = ${NODE}`);
};
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(clean);
afterAll(async () => {
  await clean();
  await db.$client.end();
});

const newRun = () =>
  insertRun(db, {
    nodeId: NODE,
    owner: "acme",
    repo: "web",
    number: 1,
    kind: "resolve",
    model: "m",
    ruleSetIds: [],
    noRules: true,
    instruction: null,
    headOid: OID,
    baseOid: "b".repeat(40),
    targetCount: 2,
    startedAt: new Date(),
  });
const proposal = (
  ref: string,
  over: Partial<FixProposal> = {},
): FixProposal => ({
  ref,
  explanation: "x",
  reply: "r",
  noChange: false,
  changes: [],
  ...over,
});
const entry = (ref: string) => ({
  proposal: proposal(ref),
  targetKind: "thread" as const,
  targetPath: "a.txt",
  targetLine: 3,
  diff: "diff",
  edits: [],
});

it("knows which run is running and sweeps one that has no live handle", async () => {
  const run = await newRun();
  expect(await runningRunId(db, NODE)).toBe(run.id);
  await sweepInterrupted(db, NODE, () => true, new Date());
  expect(await runningRunId(db, NODE)).toBe(run.id);
  await sweepInterrupted(db, NODE, () => false, new Date());
  expect(await runningRunId(db, NODE)).toBeNull();
  await patchRun(db, run.id, { status: "done" });
});

it("closes the earlier proposal of a target when a new one arrives, and keeps it", async () => {
  const run = await newRun();
  const [first] = await insertProposals(
    db,
    run,
    [entry("thread:T1")],
    new Date(),
  );
  const [second] = await insertProposals(
    db,
    run,
    [entry("thread:T1")],
    new Date(),
  );
  const live = await liveProposals(db, NODE);
  expect(live.map((p) => p.id)).toEqual([second.id]);
  const all = await db.execute<{ state: string }>(
    sql`select state from resolve_proposals where id = ${first.id}`,
  );
  expect(all[0].state).toBe("superseded");
});

it("follows the state machine and refuses a move it does not allow", async () => {
  const run = await newRun();
  const [p] = await insertProposals(db, run, [entry("thread:T1")], new Date());
  expect(await transition(db, p.id, "applied")).toBeNull();
  expect(
    (await transition(db, p.id, "approved", { approvedSeq: 1 }))?.state,
  ).toBe("approved");
  expect((await transition(db, p.id, "applied"))?.state).toBe("applied");
  expect(await transition(db, p.id, "rejected")).toBeNull();
});

it("numbers approvals in order", async () => {
  const run = await newRun();
  const [a, b] = await insertProposals(
    db,
    run,
    [entry("thread:A"), entry("thread:B")],
    new Date(),
  );
  expect(await nextApprovalSeq(db, NODE)).toBe(1);
  await transition(db, a.id, "approved", { approvedSeq: 1 });
  await transition(db, b.id, "approved", {
    approvedSeq: await nextApprovalSeq(db, NODE),
  });
  expect(await nextApprovalSeq(db, NODE)).toBe(3);
});

it("deletes everything of a PR, proposals included", async () => {
  const run = await newRun();
  await insertProposals(db, run, [entry("thread:T1")], new Date());
  await insertPush(
    db,
    {
      nodeId: NODE,
      owner: "acme",
      repo: "web",
      number: 1,
      branch: "feat",
      message: "m",
      outcome: "pushed",
    },
    new Date(),
  );
  await deleteAllForPr(db, NODE);
  for (const table of ["resolve_runs", "resolve_proposals", "resolve_pushes"]) {
    const rows = await db.execute<{ n: number }>(
      sql.raw(
        `select count(*)::int as n from ${table} where node_id = '${NODE}'`,
      ),
    );
    expect(rows[0].n).toBe(0);
  }
});
