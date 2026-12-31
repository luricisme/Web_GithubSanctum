import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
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
import type { FixProposal } from "@/lib/ai/output-schema";
import type { Worktree } from "@/lib/ai/types";
import { acquireRunLock } from "@/server/ai/run-lock";
import { ensureWorktree } from "@/server/ai/worktree";
import { getDb } from "@/server/db/client";
import { activityEntries, resolvePushes } from "@/server/db/schema";
import { applyApproved } from "@/server/resolve/apply";
import {
  commitAndPush,
  prepareCommit,
  realCommitDeps,
} from "@/server/resolve/commit";
import { busySentences } from "@/server/runs/active-runs";
import { diffOfProposal } from "@/server/resolve/diffs";
import {
  insertProposals,
  insertRun,
  liveProposals,
  nextApprovalSeq,
  transition,
} from "@/server/resolve/store";
import {
  advanceRemote,
  git,
  makeResolveWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";

// Feature 009, research R5 and R6: one commit with the clone's identity and no trailer, no hook, a normal push
// to the head branch only, and a moved branch that keeps the work. Real git against a local bare origin.

const db = getDb();
const NODE = "PR_commit_test";
const REF = { owner: "octo", repo: "world", number: 7 };
let world: World;
let worktree: Worktree;

const text = (path: string) => readFileSync(join(worktree.path, path), "utf8");

async function approvedAndApplied(
  ref: string,
  path: string,
  edit: (t: string) => string,
) {
  const p: FixProposal = {
    ref,
    explanation: "Renamed the total.",
    reply: "r",
    noChange: false,
    changes: [{ path, after: edit(text(path)), created: false }],
  };
  const made = await diffOfProposal(worktree, p);
  if (!made.ok) throw new Error("diff");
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
    headOid: worktree.headOid,
    baseOid: "b".repeat(40),
    targetCount: 1,
    startedAt: new Date(),
  });
  const [row] = await insertProposals(
    db,
    run,
    [
      {
        proposal: p,
        targetKind: "thread",
        targetPath: path,
        targetLine: 4,
        diff: made.value,
        edits: [],
      },
    ],
    new Date(),
  );
  await transition(db, row.id, "approved", {
    approvedSeq: await nextApprovalSeq(db, NODE),
  });
  return row;
}
const applyAll = () => applyApproved(db, NODE, worktree, new Date());
const originTip = (branch: string) =>
  git(join(world.root, "origin.git"), "rev-parse", `refs/heads/${branch}`);

async function fresh() {
  world = makeResolveWorld();
  publishPullRef(world, 7, world.featSha);
  const made = await ensureWorktree(world.reposFolder, targetFor(world));
  if (!made.ok) throw new Error("worktree");
  worktree = made.value;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(async () => {
  await db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);
  await db.execute(sql`delete from resolve_pushes where node_id = ${NODE}`);
  await db.delete(activityEntries).where(eq(activityEntries.owner, "octo"));
  await fresh();
});
afterEach(() => world.cleanup());
afterAll(async () => {
  await db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);
  await db.execute(sql`delete from resolve_pushes where node_id = ${NODE}`);
  await db.delete(activityEntries).where(eq(activityEntries.owner, "octo"));
  await db.$client.end();
});

/** What the confirm would send: the preview's fingerprint of the worktree as it is now. */
const input = async (
  message = "Address review comments\n\n- src/cart.js:4: Renamed the total.",
  at = worktree,
) => {
  const prepared = await prepareCommit(db, NODE, at, target());
  return {
    nodeId: NODE,
    ref: REF,
    message,
    fingerprint: prepared.ok ? prepared.preview.fingerprint : "0".repeat(64),
  };
};
const target = () => targetFor(world);

describe("prepareCommit", () => {
  it("drafts the message from the applied proposals and lists the files with the branch", async () => {
    await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    await applyAll();
    writeFileSync(join(worktree.path, "notes.txt"), "mine\n");
    const result = await prepareCommit(db, NODE, worktree, target());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview).toMatchObject({
      subject: "Address review comments",
      branch: "feat/x",
      unpushedCommit: false,
    });
    expect(result.preview.message).toContain(
      "- src/cart.js:4: Renamed the total.",
    );
    expect(
      result.preview.combined.files.map((f) => [f.path, f.source]).sort(),
    ).toEqual([
      ["notes.txt", "hand"],
      ["src/cart.js", "ai"],
    ]);
    // reading made no commit and left no staged entry
    expect(git(worktree.path, "rev-parse", "HEAD")).toBe(world.featSha);
    expect(git(worktree.path, "diff", "--cached", "--name-only")).toBe("");
  });

  it("refuses with nothing to commit and a stale head", async () => {
    expect(await prepareCommit(db, NODE, worktree, target())).toMatchObject({
      ok: false,
      failure: { code: "nothing_to_commit" },
    });
    await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    await applyAll();
    expect(
      await prepareCommit(db, NODE, worktree, {
        ...target(),
        headOid: "c".repeat(40),
      }),
    ).toMatchObject({ ok: false, failure: { code: "stale_head" } });
  });
});

describe("commitAndPush", () => {
  it("makes one commit with the clone's identity and the exact message, and pushes only the head branch", async () => {
    const a = await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    const b = await approvedAndApplied("thread:2", "src/util.js", (t) =>
      t.replace("Math.min(", "Math.max("),
    );
    await applyAll();
    const mainBefore = originTip("main");
    const message = "Address review comments\n\n- two things";
    const deps = realCommitDeps();
    let named: string[] = [];
    const result = await commitAndPush(
      db,
      await input(message),
      worktree,
      target(),
      {
        ...deps,
        push: (pushed) => {
          named = busySentences();
          return deps.push(pushed);
        },
      },
    );
    expect(result.ok).toBe(true);
    // What the desktop app names before it quits (feature 014).
    expect(named).toEqual(["Commit and push to octo/world#7"]);
    expect(busySentences()).toEqual([]);
    if (!result.ok) return;
    expect(originTip("feat/x")).toBe(result.commitOid);
    expect(originTip("main")).toBe(mainBefore);
    const count = git(
      worktree.path,
      "rev-list",
      "--count",
      `${world.featSha}..HEAD`,
    );
    expect(count).toBe("1");
    expect(git(worktree.path, "log", "-1", "--format=%an <%ae>")).toBe(
      "Test <test@example.invalid>",
    );
    expect(git(worktree.path, "log", "-1", "--format=%B")).toBe(message);
    expect(git(worktree.path, "log", "-1", "--format=%B")).not.toMatch(
      /co-authored|signed-off/i,
    );
    expect(
      git(worktree.path, "show", "--name-only", "--format=", "HEAD")
        .split(/\r?\n/)
        .sort(),
    ).toEqual(["src/cart.js", "src/util.js"]);
    expect(result.commitUrl).toBe(
      `https://github.com/octo/world/commit/${result.commitOid}`,
    );
    const states = (await liveProposals(db, NODE)).map((p) => [
      p.id,
      p.state,
      p.pushId,
    ]);
    expect(states).toEqual([
      [a.id, "pushed", result.push.id],
      [b.id, "pushed", result.push.id],
    ]);
    const [entry] = await db
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.owner, "octo"));
    expect(entry).toMatchObject({
      kind: "commit_pushed",
      result: "ok",
      number: 7,
    });
    expect(JSON.stringify(entry)).not.toContain(message);
  });

  it("commits nothing when the worktree changed after the preview", async () => {
    await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    await applyAll();
    writeFileSync(join(worktree.path, "new.txt"), "shown\n");
    const confirmed = await input();
    writeFileSync(join(worktree.path, "new.txt"), "not shown\n");
    const result = await commitAndPush(db, confirmed, worktree, target());
    expect(result).toMatchObject({
      ok: false,
      failure: { code: "preview_changed" },
    });
    expect(git(worktree.path, "rev-parse", "HEAD")).toBe(world.featSha);
    expect(originTip("feat/x")).toBe(world.featSha);
    expect(git(worktree.path, "diff", "--cached", "--name-only")).toBe("");
  });

  it("does not run a repository hook", async () => {
    await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    await applyAll();
    const hook = join(world.clone, ".git", "hooks", "pre-commit");
    writeFileSync(hook, "#!/bin/sh\necho blocked >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const result = await commitAndPush(db, await input(), worktree, target());
    expect(result.ok).toBe(true);
  });

  it("fails with commit_failed and stages nothing when no git identity is set", async () => {
    await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    await applyAll();
    const saved = process.env.GIT_CONFIG_GLOBAL;
    const empty = join(world.root, "empty-gitconfig");
    writeFileSync(empty, "");
    process.env.GIT_CONFIG_GLOBAL = empty;
    try {
      const result = await commitAndPush(db, await input(), worktree, target());
      expect(result).toMatchObject({
        ok: false,
        failure: { code: "ai", failure: { reason: "commit_failed" } },
      });
    } finally {
      process.env.GIT_CONFIG_GLOBAL = saved;
    }
    expect(git(worktree.path, "rev-parse", "HEAD")).toBe(world.featSha);
    expect(originTip("feat/x")).toBe(world.featSha);
  });

  it("keeps the commit and never forces when the branch moved, then pushes that same commit later", async () => {
    await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    await applyAll();
    const moved = advanceRemote(world, "feat/x");
    const result = await commitAndPush(db, await input(), worktree, target());
    expect(result).toMatchObject({
      ok: false,
      failure: { code: "ai", failure: { reason: "push_branch_moved" } },
    });
    expect(originTip("feat/x")).toBe(moved);
    const local = git(worktree.path, "rev-parse", "HEAD");
    expect(local).not.toBe(world.featSha);
    const [pushRow] = await db
      .select()
      .from(resolvePushes)
      .where(eq(resolvePushes.nodeId, NODE));
    expect(pushRow).toMatchObject({
      outcome: "failed",
      failureReason: "push_branch_moved",
      commitOid: local,
    });
    expect((await liveProposals(db, NODE))[0].state).toBe("applied");
    const [failedEntry] = await db
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.owner, "octo"));
    expect(failedEntry.result).toBe("failed");

    const prepared = await prepareCommit(
      db,
      NODE,
      { ...worktree, headOid: local },
      target(),
    );
    expect(prepared).toMatchObject({
      ok: true,
      preview: { unpushedCommit: true },
    });
    // The remote went back (for example the other push was removed): the same commit goes out, no second commit.
    git(
      join(world.root, "origin.git"),
      "update-ref",
      "refs/heads/feat/x",
      world.featSha,
    );
    const retry = await commitAndPush(
      db,
      await input(undefined, { ...worktree, headOid: local }),
      { ...worktree, headOid: local },
      target(),
    );
    expect(retry.ok).toBe(true);
    expect(
      git(worktree.path, "rev-list", "--count", `${world.featSha}..HEAD`),
    ).toBe("1");
  });

  it("refuses a stale head before any commit, a fork and a message that is empty", async () => {
    await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    await applyAll();
    expect(
      await commitAndPush(db, await input(), worktree, {
        ...target(),
        headOid: "c".repeat(40),
      }),
    ).toMatchObject({
      ok: false,
      failure: { code: "stale_head" },
    });
    expect(
      await commitAndPush(db, await input(), worktree, {
        ...target(),
        headRepo: "other/world",
      }),
    ).toMatchObject({
      ok: false,
      failure: { code: "ai", failure: { reason: "fork_unsupported" } },
    });
    expect(
      await commitAndPush(db, await input("   "), worktree, target()),
    ).toMatchObject({
      ok: false,
      failure: { code: "not_ready" },
    });
    expect(git(worktree.path, "rev-parse", "HEAD")).toBe(world.featSha);
  });

  it("is refused while a run holds the lock, and says there is nothing to commit when there is none", async () => {
    await approvedAndApplied("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let total = 0;"),
    );
    await applyAll();
    const lock = await acquireRunLock(worktree.path, "fix");
    if (!lock.ok) throw new Error("lock");
    expect(
      await commitAndPush(db, await input(), worktree, target()),
    ).toMatchObject({
      ok: false,
      failure: { code: "ai", failure: { reason: "run_in_progress" } },
    });
    await lock.value();
    git(worktree.path, "checkout", "--", ".");
    expect(
      await commitAndPush(db, await input(), worktree, target()),
    ).toMatchObject({
      ok: false,
      failure: { code: "nothing_to_commit" },
    });
  });
});
