import { writeFileSync } from "node:fs";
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
import { startRun } from "@/server/ai/copilot-run";
import { ensureWorktree, isWorktreeDirty } from "@/server/ai/worktree";
import type { PrDetailResult } from "@/server/github";
import { getDb } from "@/server/db/client";
import { activityEntries, resolveRuns } from "@/server/db/schema";
import { buildProposalDiffs } from "@/server/resolve/diffs";
import {
  startResolveJob,
  type ResolveDeps,
  type ResolveJobInput,
  type StartedJob,
} from "@/server/resolve/run";
import { liveProposals } from "@/server/resolve/store";
import { busySentences, cancelActiveRun } from "@/server/runs/active-runs";
import {
  fakeCommand,
  useFake,
  type FakeSession,
} from "../support/fake-session";
import {
  git,
  makeResolveWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";
import { resolveKey } from "@/server/resolve/run";

// The resolve run end to end (specs/009-resolve-comments-flow/research.md R1, R2, R11): real git against a
// local bare repository, the stand-in copilot and the test database. No GitHub, no network.

const db = getDb();
const SIGNED_IN = '{"loggedInUsers":[{"login":"tester"}]}';
const NODE = "PR_node_resolve_7";
const REF = { owner: "octo", repo: "world", number: 7 };
const iso = "2026-12-01T10:00:00Z";
const url = "https://github.com/octo/world/pull/7#x";

let world: World;
let fake: FakeSession;
let author = "me";

const thread = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  path: "src/cart.js",
  side: "right" as const,
  line: 4,
  startLine: null,
  originalLine: 4,
  isResolved: false,
  isOutdated: false,
  resolvedBy: null,
  diffHunk: "@@",
  comments: [
    {
      id: `${id}c`,
      author: "reviewer-a",
      createdAt: iso,
      body: "Please fix.",
      url,
    },
  ],
  commentsTotal: 1,
  ...over,
});
const detail = (): PrDetailResult =>
  ({
    kind: "open",
    partial: [],
    detail: {
      threads: [thread("T1"), thread("T2", { path: "src/util.js", line: 2 })],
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
    },
  }) as unknown as PrDetailResult;

const answerFile = (name: string, answer: unknown) => {
  const file = join(fake.dir, name);
  writeFileSync(
    file,
    typeof answer === "string" ? answer : JSON.stringify(answer),
  );
  fake.set({ FAKE_COPILOT_ANSWER_FILE: file, FAKE_COPILOT_SCENARIO: "answer" });
};

function depsFor(over: Partial<ResolveDeps> = {}): ResolveDeps {
  return {
    now: () => new Date(),
    fetchTarget: async () => ({
      kind: "open",
      target: targetFor(world),
      nodeId: NODE,
      authorLogin: author,
      viewerLogin: "me",
      isDraft: false,
      title: "A title",
      body: "A body",
    }),
    fetchDetail: async () => detail(),
    ruleSets: async () => [],
    doneIds: async () => new Set(["C2"]),
    findingTargets: async () => new Map(),
    ensureWorktree: (folder, target, onProgress) =>
      ensureWorktree(folder, target, onProgress),
    isDirty: async (w) => {
      const s = await isWorktreeDirty(w);
      return !s.ok || s.value.dirty;
    },
    startRun: (input) =>
      startRun({
        ...input,
        copilotCommand: fakeCommand(),
        configText: SIGNED_IN,
      }),
    buildDiffs: buildProposalDiffs,
    ...over,
  };
}

const input = (over: Partial<ResolveJobInput> = {}): ResolveJobInput => ({
  nodeId: NODE,
  ref: REF,
  targets: ["thread:T1", "thread:T2", "comment:C1"],
  model: "test-model",
  reposFolder: world.reposFolder,
  ruleSetIds: [],
  ...over,
});

async function run(deps: ResolveDeps, over: Partial<ResolveJobInput> = {}) {
  const started = (await startResolveJob(input(over), deps, db)) as StartedJob;
  expect("runId" in started).toBe(true);
  await started.done;
  const [row] = await db
    .select()
    .from(resolveRuns)
    .where(eq(resolveRuns.id, started.runId));
  return row;
}

const edit = (path: string, find: string, replace: string) => ({
  path,
  find,
  replace,
});
const change = (ref: string, edits: unknown[]) => ({
  ref,
  explanation: "Changed it.",
  reply: "Done.",
  noChangeNeeded: false,
  edits,
});
const noChange = (ref: string) => ({
  ref,
  explanation: "Fine as is.",
  reply: "Intended.",
  noChangeNeeded: true,
});

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  world = makeResolveWorld();
  publishPullRef(world, 7, world.featSha);
});
afterAll(async () => {
  await db.execute(sql`delete from resolve_runs`);
  await db.execute(sql`delete from activity_entries where owner = 'octo'`);
  world.cleanup();
  await db.$client.end();
});
beforeEach(async () => {
  author = "me";
  fake = useFake("answer");
  await db.execute(sql`delete from resolve_runs`);
  await db.delete(activityEntries).where(eq(activityEntries.owner, "octo"));
});
afterEach(() => {
  fake.restore();
});

describe("a resolve run", () => {
  it("stores one proposal per answered target with a git diff, and leaves the worktree clean", async () => {
    answerFile("a.json", {
      proposals: [
        change("thread:T1", [
          edit("src/cart.js", "sum += item.price;", "sum += item.price * 2;"),
        ]),
        noChange("thread:T2"),
        change("comment:C1", [
          { path: "tests/cart.test.js", create: "test('x', () => {});\n" },
        ]),
      ],
    });
    const row = await run(depsFor());
    expect(row).toMatchObject({
      status: "done",
      failureReason: null,
      proposalsKept: 3,
      proposalsFailed: 0,
      kind: "resolve",
    });
    const proposals = await liveProposals(db, NODE);
    expect(proposals.map((p) => [p.ref, p.state, p.noChange])).toEqual([
      ["thread:T1", "proposed", false],
      ["thread:T2", "proposed", true],
      ["comment:C1", "proposed", false],
    ]);
    expect(proposals[0].diff).toContain("+    sum += item.price * 2;");
    expect(proposals[0]).toMatchObject({
      targetPath: "src/cart.js",
      targetLine: 4,
      headOid: world.featSha,
    });
    expect(proposals[1].diff).toBe("");
    expect(proposals[2].diff).toContain("new file mode");
    expect(proposals[0].reply).toBe("Done.");
    const wt = (await ensureWorktree(world.reposFolder, targetFor(world))) as {
      ok: true;
      value: { path: string };
    };
    expect(git(wt.value.path, "status", "--porcelain")).toBe("");
    // the prompt carried the targets that were not skipped, the argument list is read-only
    const argv = fake.record()!.argv;
    expect(argv).toContain("--deny-tool=write");
  });

  it("keeps the good proposals and names the ones that failed on their own", async () => {
    answerFile("b.json", {
      proposals: [
        change("thread:T1", [edit("src/cart.js", "nothing like this", "x")]),
        change("thread:T2", [edit("src/util.js", "Math.min(", "Math.max(")]),
      ],
    });
    const row = await run(depsFor());
    expect(row.status).toBe("done");
    expect(row.proposalsKept).toBe(1);
    expect(row.failed).toEqual(
      expect.arrayContaining([
        { ref: "thread:T1", reason: "find_not_found" },
        { ref: "comment:C1", reason: "no_answer" },
      ]),
    );
  });

  it("skips a target that is resolved or done, and fails the run when nothing is left", async () => {
    const resolved = detail();
    if (resolved.kind === "open")
      resolved.detail.threads = [thread("T1", { isResolved: true })] as never;
    const row = await run(depsFor({ fetchDetail: async () => resolved }), {
      targets: ["thread:T1", "comment:C2"],
    });
    expect(row).toMatchObject({
      status: "failed",
      failureReason: "no_targets",
    });
    expect(row.failed).toEqual([
      { ref: "thread:T1", reason: "resolved" },
      { ref: "comment:C2", reason: "gone" },
    ]);
    expect(fake.record()).toBeNull(); // Copilot was never started
  });

  it("fails the whole run on an answer that cannot be read, and keeps nothing", async () => {
    answerFile("c.txt", "this is not json");
    const row = await run(depsFor());
    expect(row).toMatchObject({
      status: "failed",
      failureReason: "invalid_output",
    });
    expect(await liveProposals(db, NODE)).toEqual([]);
  });

  it("fails a run whose every change does not apply as nothing_usable", async () => {
    answerFile("d.json", {
      proposals: [
        change("thread:T1", [edit("src/cart.js", "nope", "x")]),
        change("thread:T2", [edit("src/util.js", "nope", "x")]),
        change("comment:C1", [edit("src/util.js", "nope", "x")]),
      ],
    });
    const row = await run(depsFor());
    expect(row).toMatchObject({
      status: "failed",
      failureReason: "nothing_usable",
    });
  });

  it("refuses to start on a worktree with changes of mine, and runs nothing", async () => {
    const made = await ensureWorktree(world.reposFolder, targetFor(world));
    if (!made.ok) throw new Error("worktree");
    writeFileSync(join(made.value.path, "mine.txt"), "my work\n");
    answerFile("e.json", { proposals: [] });
    const row = await run(depsFor());
    expect(row).toMatchObject({
      status: "failed",
      failureReason: "dirty_worktree",
    });
    expect(fake.record()).toBeNull();
    git(made.value.path, "clean", "-fdq");
  });

  it("refuses a PR that is not mine, a fork, an ended PR and a second run", async () => {
    author = "someone-else";
    expect(await startResolveJob(input(), depsFor(), db)).toMatchObject({
      ok: false,
      code: "not_mine",
    });
    author = "me";
    const forked = depsFor({
      fetchTarget: async () => ({
        kind: "open",
        target: { ...targetFor(world), headRepo: "someone/world" },
        nodeId: NODE,
        authorLogin: "me",
        viewerLogin: "me",
        isDraft: false,
        title: "t",
        body: "b",
      }),
    });
    expect(await startResolveJob(input(), forked, db)).toMatchObject({
      ok: false,
      code: "fork_unsupported",
    });
    const ended = depsFor({
      fetchTarget: async () => ({ kind: "ended", state: "merged" }),
    });
    expect(await startResolveJob(input(), ended, db)).toMatchObject({
      ok: false,
      code: "pr_ended",
    });
    expect(
      await startResolveJob(input({ targets: [] }), depsFor(), db),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(
      await startResolveJob(
        input({
          targets: Array.from({ length: 21 }, (_, i) => `thread:T${i}`),
        }),
        depsFor(),
        db,
      ),
    ).toMatchObject({ ok: false, code: "invalid_input" });

    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    const first = (await startResolveJob(input(), depsFor(), db)) as StartedJob;
    expect(await startResolveJob(input(), depsFor(), db)).toMatchObject({
      ok: false,
      code: "run_in_progress",
    });
    await cancelActiveRun(resolveKey(first.runId));
    await first.done;
  });

  it("can be cancelled and then reports it", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    const started = (await startResolveJob(
      input(),
      depsFor(),
      db,
    )) as StartedJob;
    await new Promise((r) => setTimeout(r, 1500));
    // What the desktop app names before it quits (feature 014), and no longer when it has ended.
    expect(busySentences()).toEqual(["AI fix for octo/world#7"]);
    expect(await cancelActiveRun(resolveKey(started.runId))).toBe(true);
    await started.done;
    expect(busySentences()).toEqual([]);
    const [row] = await db
      .select()
      .from(resolveRuns)
      .where(eq(resolveRuns.id, started.runId));
    expect(row).toMatchObject({
      status: "cancelled",
      failureReason: "cancelled",
    });
  }, 40_000);

  it("a new run for a target closes its earlier proposal and keeps it", async () => {
    answerFile("f.json", { proposals: [noChange("thread:T1")] });
    await run(depsFor(), { targets: ["thread:T1"] });
    answerFile("g.json", { proposals: [noChange("thread:T1")] });
    await run(depsFor(), { targets: ["thread:T1"] });
    expect((await liveProposals(db, NODE)).length).toBe(1);
    const all = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from resolve_proposals where node_id = ${NODE}`,
    );
    expect(all[0].n).toBe(2);
  });
});
