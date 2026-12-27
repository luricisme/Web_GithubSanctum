import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import type { Worktree } from "@/lib/ai/types";
import { ensureWorktree } from "@/server/ai/worktree";
import { combinedDiff } from "@/server/resolve/apply";
import {
  quickCheckView,
  runCommand,
  runQuickCheck,
} from "@/server/resolve/quick-check";
import { getDb } from "@/server/db/client";
import { setQuickCheck } from "@/server/settings/quick-check";
import {
  makeResolveWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";

// Feature 009, research R8: the quick check runs only when asked, as a program with arguments, with limits and
// a scrubbed environment, and its result goes out of date when the worktree changes.

const db = getDb();
const NODE = "PR_qc_test";
const INPUT = { nodeId: NODE, owner: "octo", repo: "world", number: 7 };
const node = `"${process.execPath}"`;
let world: World;
let worktree: Worktree;
let scripts: string;

const script = (name: string, body: string) => {
  const path = join(scripts, name);
  writeFileSync(path, body);
  return `${node} "${path}"`;
};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  world = makeResolveWorld();
  publishPullRef(world, 7, world.featSha);
  const made = await ensureWorktree(world.reposFolder, targetFor(world));
  if (!made.ok) throw new Error("worktree");
  worktree = made.value;
  scripts = mkdtempSync(join(tmpdir(), "qc-scripts-"));
});
afterAll(async () => {
  await db.execute(
    sql`delete from resolve_quick_checks where node_id = ${NODE}`,
  );
  await db.execute(sql`delete from quick_check_commands`);
  await db.execute(sql`delete from activity_entries where owner = 'octo'`);
  world.cleanup();
  rmSync(scripts, { recursive: true, force: true });
  await db.$client.end();
});
beforeEach(async () => {
  await db.execute(
    sql`delete from resolve_quick_checks where node_id = ${NODE}`,
  );
  await db.execute(sql`delete from quick_check_commands`);
});
afterEach(() => {
  process.env.GITHUB_TOKEN = "";
});

describe("runCommand", () => {
  it("passes, fails and reports the output", async () => {
    const ok = await runCommand(
      process.execPath,
      ["-e", "console.log('all good')"],
      worktree.path,
    );
    expect(ok).toMatchObject({ status: "passed", exitCode: 0 });
    expect(ok.outputTail).toContain("all good");
    const bad = await runCommand(
      process.execPath,
      ["-e", "console.error('broken'); process.exit(3)"],
      worktree.path,
    );
    expect(bad).toMatchObject({ status: "failed", exitCode: 3 });
    expect(bad.outputTail).toContain("broken");
  });

  it("stops a command that runs too long and says so", async () => {
    const result = await runCommand(
      process.execPath,
      ["-e", "setTimeout(()=>{}, 60000)"],
      worktree.path,
      {
        timeoutMs: 800,
        maxBytes: 1_000_000,
      },
    );
    expect(result.status).toBe("timed_out");
    expect(result.outputTail).toContain("[stopped: longer than");
    expect(result.durationMs).toBeLessThan(15_000);
  });

  it("stops a command that prints too much", async () => {
    const result = await runCommand(
      process.execPath,
      ["-e", "setInterval(()=>process.stdout.write('x'.repeat(4000)), 5)"],
      worktree.path,
      { timeoutMs: 20_000, maxBytes: 20_000 },
    );
    expect(result.status).toBe("failed");
    expect(result.outputTail).toContain("[stopped: more than");
  });

  it("runs in the worktree and without the app's secrets", async () => {
    process.env.GITHUB_TOKEN = "ghp_" + "S".repeat(36);
    process.env.JIRA_API_TOKEN = "jira-secret";
    const result = await runCommand(
      process.execPath,
      [
        "-e",
        "console.log(process.cwd()); console.log(['GITHUB_TOKEN','JIRA_API_TOKEN','DATABASE_URL'].map(k=>k+'='+(process.env[k]||'')).join('|'))",
      ],
      worktree.path,
    );
    expect(result.outputTail).toContain(
      "GITHUB_TOKEN=|JIRA_API_TOKEN=|DATABASE_URL=",
    );
    expect(result.outputTail.toLowerCase()).toContain(
      worktree.path.toLowerCase().replace(/\\/g, "\\").slice(-20),
    );
    delete process.env.JIRA_API_TOKEN;
  });

  it("reports a program that cannot start as a failed check", async () => {
    const result = await runCommand(
      join(scripts, "does-not-exist.exe"),
      [],
      worktree.path,
    );
    expect(result.status).toBe("failed");
  });
});

describe("runQuickCheck", () => {
  it("does nothing without a configured command", async () => {
    expect(await runQuickCheck(db, INPUT, worktree)).toMatchObject({
      ok: false,
      reason: "not_configured",
    });
  });

  it("stores the result with the worktree's fingerprint, and it goes out of date when the worktree changes", async () => {
    expect(
      await setQuickCheck(
        "octo",
        "world",
        script("pass.js", "console.log('ok')"),
      ),
    ).toEqual({ ok: true });
    const outcome = await runQuickCheck(db, INPUT, worktree);
    expect(outcome.ok && outcome.view).toMatchObject({
      status: "passed",
      outOfDate: false,
    });
    const now = (await combinedDiff(worktree, [])).fingerprint;
    expect(await quickCheckView(db, NODE, true, now)).toMatchObject({
      status: "passed",
      outOfDate: false,
    });
    writeFileSync(join(worktree.path, "src", "cart.js"), "changed\n");
    const changed = (await combinedDiff(worktree, [])).fingerprint;
    expect(await quickCheckView(db, NODE, true, changed)).toMatchObject({
      outOfDate: true,
    });
    writeFileSync(
      join(worktree.path, "src", "cart.js"),
      "function total(items) {\n  let sum = 0;\n  for (const item of items) {\n    sum += item.price;\n  }\n  return sum;\n}\nmodule.exports = { total };\n",
    );
  });

  it("keeps a failed result and refuses a command that cannot be started", async () => {
    await setQuickCheck(
      "octo",
      "world",
      script("fail.js", "console.error('lint failed'); process.exit(1)"),
    );
    const outcome = await runQuickCheck(db, INPUT, worktree);
    expect(outcome.ok && outcome.view).toMatchObject({ status: "failed" });
    expect(outcome.ok && outcome.view.outputTail).toContain("lint failed");
    await db.execute(
      sql`update quick_check_commands set command = 'C:\\nowhere\\gone.exe --x'`,
    );
    expect(await runQuickCheck(db, INPUT, worktree)).toMatchObject({
      ok: false,
      reason: "cannot_start",
    });
  });
});
