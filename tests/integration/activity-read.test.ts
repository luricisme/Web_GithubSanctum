import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadActivity, loadRuleStats } from "@/server/activity/read";
import { getDb } from "@/server/db/client";
import { recordActivity, recordFindingOutcome } from "@/server/activity/record";

const db = getDb();
const reset = async () => {
  await db.execute(sql`delete from activity_entries`);
  await db.execute(sql`delete from finding_outcomes`);
  await db.execute(sql`delete from review_drafts`);
  await db.execute(sql`delete from rule_sets`);
};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await reset();
  for (let i = 0; i < 53; i += 1)
    await recordActivity(db, {
      kind: i === 0 ? "pr_comment" : "clone",
      owner: "Acme",
      repo: i === 0 ? "api" : "web",
      number: 1,
      what: `entry ${i}`,
      where: "acme/web#1",
      source: "user",
      at: new Date(Date.UTC(2026, 0, 1, 0, i)),
    });
  await recordFindingOutcome(db, {
    commentId: 1,
    owner: "acme",
    repo: "web",
    number: 1,
    ruleTitle: "Names",
    ruleSetName: "Set",
    severity: "minor",
    outcome: "posted",
    edited: false,
  });
});

afterAll(async () => {
  await reset();
  await db.$client.end();
});

describe("the activity log", () => {
  it("pages newest first and lists the repositories", async () => {
    const first = await loadActivity({ repo: null, type: null, page: 1 });
    expect(first.rows).toHaveLength(50);
    expect(first.rows[0].what).toBe("entry 52");
    expect(first.older).toBe(true);
    expect(first.repositories).toEqual(["acme/api", "acme/web"]);
    const second = await loadActivity({ repo: null, type: null, page: 2 });
    expect(second.rows).toHaveLength(3);
    expect(second.older).toBe(false);
  });

  it("filters by repository and type", async () => {
    const found = await loadActivity({
      repo: "acme/api",
      type: "replies",
      page: 1,
    });
    expect(found.rows.map((r) => r.what)).toEqual(["entry 0"]);
    const none = await loadActivity({
      repo: "acme/api",
      type: "local",
      page: 1,
    });
    expect(none.rows).toEqual([]);
  });

  it("counts a finding of a rule that is gone", async () => {
    expect(await loadRuleStats()).toMatchObject([
      { title: "Names", current: false, produced: 1, posted: 1 },
    ]);
  });
});
