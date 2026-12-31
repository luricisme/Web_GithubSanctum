import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ensureWorktree } from "@/server/ai/worktree";
import { getDb } from "@/server/db/client";
import {
  activityEntries,
  resolvePushes,
  resolveRuns,
} from "@/server/db/schema";
import { recordActivity } from "@/server/activity/record";
import type { GithubClient } from "@/server/github";
import {
  cleanupEndedPr,
  cleanupEndedWorktrees,
} from "@/server/resolve/lifecycle";
import { insertProposals, insertPush, insertRun } from "@/server/resolve/store";
import { worktreePathFor } from "@/server/resolve/worktree-info";
import {
  git,
  makeResolveWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";

// Feature 009, FR-026 and FR-031 (D18): an ended PR loses its resolve data and its clean worktree; the activity
// log keeps its entries; a worktree with changes is left for me to discard.

const db = getDb();
const NODE = "PR_life_test";
const REF = { owner: "octo", repo: "world", number: 7 };
let world: World;

async function seed() {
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
    headOid: "a".repeat(40),
    baseOid: "b".repeat(40),
    targetCount: 1,
    startedAt: new Date(),
  });
  await insertProposals(
    db,
    run,
    [
      {
        proposal: {
          ref: "thread:1",
          explanation: "x",
          reply: "r",
          noChange: true,
          changes: [],
        },
        targetKind: "thread",
        targetPath: null,
        targetLine: null,
        diff: "",
        edits: [],
      },
    ],
    new Date(),
  );
  await insertPush(
    db,
    {
      nodeId: NODE,
      owner: "octo",
      repo: "world",
      number: 7,
      branch: "f",
      message: "m",
      outcome: "pushed",
    },
    new Date(),
  );
  await recordActivity(db, {
    kind: "commit_pushed",
    owner: "octo",
    repo: "world",
    number: 7,
    what: "w",
    where: "w",
    source: "s",
  });
}
const counts = async () => ({
  runs: (
    await db.select().from(resolveRuns).where(eq(resolveRuns.nodeId, NODE))
  ).length,
  pushes: (
    await db.select().from(resolvePushes).where(eq(resolvePushes.nodeId, NODE))
  ).length,
  activity: (
    await db
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.owner, "octo"))
  ).length,
});

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  world = makeResolveWorld();
  publishPullRef(world, 7, world.featSha);
});
beforeEach(async () => {
  await db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);
  await db.execute(sql`delete from resolve_pushes where node_id = ${NODE}`);
  await db.delete(activityEntries).where(eq(activityEntries.owner, "octo"));
});
afterAll(async () => {
  await db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);
  await db.execute(sql`delete from resolve_pushes where node_id = ${NODE}`);
  await db.delete(activityEntries).where(eq(activityEntries.owner, "octo"));
  world.cleanup();
  await db.$client.end();
});

describe("cleanupEndedPr", () => {
  it("deletes the runs, proposals and pushes of the PR and keeps the activity log", async () => {
    await seed();
    await cleanupEndedPr(db, REF, { reposFolder: async () => null });
    expect(await counts()).toEqual({ runs: 0, pushes: 0, activity: 1 });
  });

  it("removes a clean worktree and leaves one that holds changes", async () => {
    const made = await ensureWorktree(world.reposFolder, targetFor(world));
    if (!made.ok) throw new Error("worktree");
    const path = worktreePathFor(world.reposFolder, targetFor(world));
    writeFileSync(join(path, "mine.txt"), "unpushed\n");
    await seed();
    await cleanupEndedPr(db, REF, {
      reposFolder: async () => world.reposFolder,
    });
    expect(existsSync(path)).toBe(true);
    expect((await counts()).runs).toBe(0);

    writeFileSync(join(path, "mine.txt"), "x");
    const { rmSync } = await import("node:fs");
    rmSync(join(path, "mine.txt"));
    await cleanupEndedPr(db, REF, {
      reposFolder: async () => world.reposFolder,
    });
    expect(existsSync(path)).toBe(false);
  });

  it("keeps a worktree that holds a commit I have not pushed", async () => {
    const made = await ensureWorktree(world.reposFolder, targetFor(world));
    if (!made.ok) throw new Error("worktree");
    const path = worktreePathFor(world.reposFolder, targetFor(world));
    git(path, "commit", "-q", "--allow-empty", "-m", "not pushed");
    await seed();
    await cleanupEndedPr(db, REF, {
      reposFolder: async () => world.reposFolder,
    });
    expect(existsSync(path)).toBe(true);

    // The same commit, once it is pushed, is no longer only here.
    await seed();
    await insertPush(
      db,
      {
        nodeId: NODE,
        owner: "octo",
        repo: "world",
        number: 7,
        branch: "f",
        message: "m",
        outcome: "pushed",
        commitOid: git(path, "rev-parse", "HEAD"),
      },
      new Date(),
    );
    await cleanupEndedPr(db, REF, {
      reposFolder: async () => world.reposFolder,
    });
    expect(existsSync(path)).toBe(false);
  });

  it("after a fetch, cleans up only a PR that GitHub says has ended", async () => {
    const made = await ensureWorktree(world.reposFolder, targetFor(world));
    if (!made.ok) throw new Error("worktree");
    await seed();
    const cleaned: number[] = [];
    const run = (state: "open" | "merged") =>
      cleanupEndedWorktrees({} as GithubClient, db, {
        reposFolder: async () => world.reposFolder,
        fetchStates: async () => ({ [NODE]: state }),
        cleanup: async (_db, ref) => void cleaned.push(ref.number),
      });
    await run("open");
    expect(cleaned).toEqual([]);
    await run("merged");
    expect(cleaned).toEqual([7]);
  });

  it("does nothing for a PR it knows nothing about", async () => {
    await cleanupEndedPr(
      db,
      { owner: "nobody", repo: "none", number: 1 },
      { reposFolder: async () => null },
    );
  });
});
