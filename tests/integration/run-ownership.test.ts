import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  insertRunIfIdle,
  sweepInterrupted,
  runningRunId,
} from "@/server/resolve/store";
import { getDb } from "@/server/db/client";

// REVIEW.md finding 5: one running run per PR is a database fact, and another live process keeps its run.

const NODE = "PR_ownership";
const db = getDb();
const start = (ownerPid: number) =>
  insertRunIfIdle(db, {
    nodeId: NODE,
    owner: "octo",
    repo: "world",
    number: 1,
    kind: "resolve",
    model: "m",
    ruleSetIds: [],
    instruction: null,
    headOid: "a".repeat(40),
    baseOid: "b".repeat(40),
    targetCount: 1,
    startedAt: new Date(),
    ownerPid,
  });
const clear = () =>
  db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);

beforeEach(clear);
afterAll(async () => {
  await clear();
  await db.$client.end();
});

describe("run ownership", () => {
  it("lets only one of two starts at once create a run", async () => {
    const both = await Promise.all([start(process.pid), start(process.pid)]);
    expect(both.filter(Boolean)).toHaveLength(1);
  });

  it("keeps the run of another live process and sweeps the run of a dead one", async () => {
    const nobody = () => false;
    await start(process.ppid);
    await sweepInterrupted(db, NODE, nobody, new Date());
    expect(await runningRunId(db, NODE)).not.toBeNull();
    await clear();
    await start(2 ** 30); // no such process
    await sweepInterrupted(db, NODE, nobody, new Date());
    expect(await runningRunId(db, NODE)).toBeNull();
  });
});
