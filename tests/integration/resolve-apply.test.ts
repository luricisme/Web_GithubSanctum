import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
import type { FixProposal } from "@/lib/ai/output-schema";
import type { Worktree } from "@/lib/ai/types";
import { ensureWorktree } from "@/server/ai/worktree";
import { getDb } from "@/server/db/client";
import {
  applyApproved,
  backToProposals,
  checkDiff,
  combinedDiff,
  editDiff,
  markOutOfDate,
} from "@/server/resolve/apply";
import { diffOfProposal } from "@/server/resolve/diffs";
import {
  getProposal,
  insertProposals,
  insertRun,
  nextApprovalSeq,
  transition,
} from "@/server/resolve/store";
import {
  git,
  makeResolveWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";

// Feature 009, research R3: apply in approval order, conflicts named, Back to proposals, edited diffs and the
// combined diff. Real git against a local bare repository; proposals in the test database.

const db = getDb();
const NODE = "PR_apply_test";
let world: World;
let worktree: Worktree;

const cart = () => readFileSync(join(worktree.path, "src/cart.js"), "utf8");
const util = () => readFileSync(join(worktree.path, "src/util.js"), "utf8");

async function propose(
  ref: string,
  path: string,
  edit: (text: string) => string,
  created = false,
) {
  const before = created ? "" : readFileSync(join(worktree.path, path), "utf8");
  const p: FixProposal = {
    ref,
    explanation: "x",
    reply: "r",
    noChange: false,
    changes: [
      {
        path,
        after: created ? "export const a = 1;\n" : edit(before),
        created,
      },
    ],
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
    headOid: world.featSha,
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
        targetLine: 1,
        diff: made.value,
        edits: [],
      },
    ],
    new Date(),
  );
  return row;
}
const approve = async (id: number) =>
  transition(db, id, "approved", {
    approvedSeq: await nextApprovalSeq(db, NODE),
  });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  world = makeResolveWorld();
  publishPullRef(world, 7, world.featSha);
  const made = await ensureWorktree(world.reposFolder, targetFor(world));
  if (!made.ok) throw new Error("worktree");
  worktree = made.value;
});
afterAll(async () => {
  await db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);
  world.cleanup();
  await db.$client.end();
});
beforeEach(async () => {
  await db.execute(sql`delete from resolve_runs where node_id = ${NODE}`);
});
afterEach(() => {
  git(worktree.path, "reset", "-q");
  git(worktree.path, "checkout", "--", ".");
  git(worktree.path, "clean", "-fdq");
});

const at = () => new Date();

describe("apply and back", () => {
  it("applies approved proposals in approval order and takes them out again", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let sum = 0; // a"),
    );
    const two = await propose("thread:2", "src/util.js", (t) =>
      t.replace("Math.min(", "Math.max("),
    );
    const three = await propose("thread:3", "src/new.js", () => "", true);
    await approve(two.id);
    await approve(one.id);
    await approve(three.id);
    const results = await applyApproved(db, NODE, worktree, at());
    expect(results.map((r) => r.id)).toEqual([two.id, one.id, three.id]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(cart()).toContain("// a");
    expect(util()).toContain("Math.max(");
    expect(existsSync(join(worktree.path, "src/new.js"))).toBe(true);
    expect((await getProposal(db, one.id))?.state).toBe("applied");

    const back = await backToProposals(db, NODE, worktree, at());
    expect(back.every((r) => r.ok)).toBe(true);
    expect(git(worktree.path, "status", "--porcelain")).toBe("");
    expect((await getProposal(db, one.id))?.state).toBe("approved");
  });

  it("names a proposal that conflicts with an earlier one and leaves it unapplied", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("sum += item.price;", "sum += 1;"),
    );
    const two = await propose("thread:2", "src/cart.js", (t) =>
      t.replace("sum += item.price;", "sum += 2;"),
    );
    await approve(one.id);
    await approve(two.id);
    const results = await applyApproved(db, NODE, worktree, at());
    expect(results[0].ok).toBe(true);
    expect(results[1]).toMatchObject({ id: two.id, ok: false });
    expect(results[1].error).toBeTruthy();
    expect(cart()).toContain("sum += 1;");
    const failed = await getProposal(db, two.id);
    expect(failed?.state).toBe("apply_failed");
    expect(failed?.applyError).toBeTruthy();
  });

  it("keeps a change of mine in another file when going back", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let sum = 0; // a"),
    );
    await approve(one.id);
    await applyApproved(db, NODE, worktree, at());
    writeFileSync(join(worktree.path, "notes.txt"), "mine\n");
    const back = await backToProposals(db, NODE, worktree, at());
    expect(back[0].ok).toBe(true);
    expect(existsSync(join(worktree.path, "notes.txt"))).toBe(true);
    expect(cart()).not.toContain("// a");
  });

  it("does not take out a proposal whose lines I changed, and says so", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let sum = 0; // a"),
    );
    await approve(one.id);
    await applyApproved(db, NODE, worktree, at());
    writeFileSync(
      join(worktree.path, "src/cart.js"),
      cart().replace("// a", "// mine"),
    );
    const back = await backToProposals(db, NODE, worktree, at());
    expect(back[0]).toMatchObject({ id: one.id, ok: false });
    expect((await getProposal(db, one.id))?.state).toBe("applied");
  });
});

describe("edited diffs", () => {
  it("accepts a diff that applies and marks it edited, and refuses one that does not", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let sum = 0; // a"),
    );
    const row = (await getProposal(db, one.id))!;
    const better = row.diff.replace("// a", "// better");
    expect(await editDiff(db, row, better, worktree, at())).toEqual({
      ok: true,
    });
    const stored = await getProposal(db, one.id);
    expect(stored).toMatchObject({ diffEdited: true });
    expect(stored?.diff).toContain("// better");
    const broken = better.replace("let sum = 0;", "let nothing = 0;");
    const refused = await editDiff(db, stored!, broken, worktree, at());
    expect(refused.ok).toBe(false);
    expect((await getProposal(db, one.id))?.diff).toContain("// better");
  });

  it("refuses to edit while a proposal is applied", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let sum = 0; // a"),
    );
    await approve(one.id);
    await applyApproved(db, NODE, worktree, at());
    const row = (await getProposal(db, one.id))!;
    expect(await editDiff(db, row, row.diff, worktree, at())).toMatchObject({
      ok: false,
      code: "applied",
    });
  });

  it("checkDiff tells a diff that applies from one that does not", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let sum = 0; // a"),
    );
    const row = (await getProposal(db, one.id))!;
    expect(await checkDiff(worktree, row.diff)).toEqual({ ok: true });
    expect((await checkDiff(worktree, "not a diff")).ok).toBe(false);
  });
});

describe("the combined diff", () => {
  it("lists applied files as ai and my own files as hand, with counts and a fingerprint that follows the worktree", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let sum = 0; // a"),
    );
    await approve(one.id);
    await applyApproved(db, NODE, worktree, at());
    writeFileSync(join(worktree.path, "src/util.js"), util() + "// mine\n");
    writeFileSync(join(worktree.path, "fresh.txt"), "new by hand\n");
    const first = await combinedDiff(worktree, [
      (await getProposal(db, one.id))!.diff,
    ]);
    expect(first.files.map((f) => [f.path, f.source]).sort()).toEqual([
      ["fresh.txt", "hand"],
      ["src/cart.js", "ai"],
      ["src/util.js", "hand"],
    ]);
    const cartFile = first.files.find((f) => f.path === "src/cart.js")!;
    expect(cartFile).toMatchObject({ added: 1, removed: 1 });
    writeFileSync(join(worktree.path, "fresh.txt"), "changed again\n");
    const second = await combinedDiff(worktree, []);
    expect(second.fingerprint).not.toBe(first.fingerprint);
    git(worktree.path, "reset", "-q");
  });

  it("is empty for a clean worktree", async () => {
    expect((await combinedDiff(worktree, [])).files).toEqual([]);
  });
});

describe("when the PR head moved", () => {
  it("marks every proposal made on an older head as out of date, except one already pushed", async () => {
    const one = await propose("thread:1", "src/cart.js", (t) =>
      t.replace("let sum = 0;", "let sum = 0; // a"),
    );
    const two = await propose("thread:2", "src/util.js", (t) =>
      t.replace("Math.min(", "Math.max("),
    );
    await approve(two.id);
    await transition(db, two.id, "applied");
    await transition(db, two.id, "pushed");
    expect(await markOutOfDate(db, NODE, world.featSha, at())).toBe(0);
    expect(await markOutOfDate(db, NODE, "d".repeat(40), at())).toBe(1);
    expect((await getProposal(db, one.id))?.state).toBe("out_of_date");
    expect((await getProposal(db, two.id))?.state).toBe("pushed");
    // A stale proposal can only be replaced, never approved or applied.
    expect(await transition(db, one.id, "approved")).toBeNull();
  });
});
