import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { IssueSnapshot } from "@/lib/issues/schema";
import { getDb } from "@/server/db/client";
import { reviewRuns } from "@/server/db/schema";
import { readRunStatus } from "@/server/review/status";

// Feature 011: what the run panel reads of a run's issues (specs/011-linked-issues/contracts/setup-and-panel.md).
const db = getDb();

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(() => db.execute(sql`delete from review_runs`));
afterAll(async () => {
  await db.execute(sql`delete from review_runs`);
  await db.$client.end();
});

const snapshot: IssueSnapshot = {
  version: 1,
  loadedAt: "2026-12-16T00:00:00.000Z",
  jiraBaseUrl: "https://jira.example.invalid",
  found: [{ key: "ABC-7", sources: ["tc/ABC-7.tc"], priority: 1 }],
  issues: [
    {
      key: "ABC-7",
      origin: "found",
      linkedFrom: null,
      type: "Test",
      status: "Open",
      resolution: null,
      summary: "S",
      labels: [],
      description: "SECRET-TEXT",
      comments: [],
      links: [],
      steps: null,
      sourceFiles: ["tc/ABC-7.tc"],
      openDefect: false,
      markdown: "SECRET-TEXT",
    },
    {
      key: "AUTO-9",
      origin: "linked",
      linkedFrom: { key: "ABC-7", relation: "is blocked by" },
      type: "Bug",
      status: "Open",
      resolution: null,
      summary: "S",
      labels: [],
      description: "",
      comments: [],
      links: [],
      steps: null,
      sourceFiles: ["tc/ABC-7.tc"],
      openDefect: true,
      markdown: "",
    },
  ],
  failures: [
    { key: "GHO-1", reason: "not_found", origin: "found", silent: true },
    { key: "FOR-2", reason: "forbidden", origin: "found", silent: false },
  ],
  notices: ["zephyr_failed"],
  leftOutKeys: 0,
  leftOutLinked: 3,
};

async function insertRun(linkedIssues: unknown) {
  const [row] = await db
    .insert(reviewRuns)
    .values({
      nodeId: "N1",
      owner: "acme",
      repo: "web",
      number: 1,
      mode: "review",
      model: "m",
      headOid: "a".repeat(40),
      baseOid: "b".repeat(40),
      status: "done",
      linkedIssues,
    })
    .returning();
  return row.id;
}

it("returns the loaded issues, open defects, non-silent failures and notices, without issue text", async () => {
  const id = await insertRun(snapshot);
  const status = await readRunStatus(id, db, () => false);
  expect(
    status?.issues?.loaded.map((i) => [i.key, i.openDefect, i.linkedFrom]),
  ).toEqual([
    ["ABC-7", false, null],
    ["AUTO-9", true, "ABC-7"],
  ]);
  expect(status?.issues?.failed).toEqual([
    { key: "FOR-2", reason: "forbidden" },
  ]);
  expect(status?.issues?.notices).toEqual(["zephyr_failed"]);
  expect(status?.issues?.leftOutLinked).toBe(3);
  expect(JSON.stringify(status)).not.toContain("SECRET-TEXT");
});

it("returns issues null for a run with no snapshot", async () => {
  const id = await insertRun(null);
  expect((await readRunStatus(id, db, () => false))?.issues).toBeNull();
});

it("returns issues null, without failing the status, for an invalid stored snapshot", async () => {
  const id = await insertRun({ version: 99, nonsense: true });
  const status = await readRunStatus(id, db, () => false);
  expect(status).not.toBeNull();
  expect(status?.issues).toBeNull();
});
