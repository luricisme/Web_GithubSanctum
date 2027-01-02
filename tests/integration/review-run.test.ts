import { BATCH_DIFF_CHARS } from "@/lib/review/limits";
import { mkdirSync, writeFileSync, readdirSync } from "node:fs";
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
  vi,
} from "vitest";
import { startRun } from "@/server/ai/copilot-run";
import {
  discardWorktree,
  ensureWorktree,
  worktreeFolderName,
  worktreesRoot,
} from "@/server/ai/worktree";
import type { ReviewThread } from "@/lib/pr/schema";
import type { RuleSetView } from "@/lib/rules/schema";
import type { RestFileItem } from "@/server/github/schemas";
import { getDb } from "@/server/db/client";
import {
  activityEntries,
  draftComments,
  reviewDrafts,
  reviewRuns,
} from "@/server/db/schema";
import {
  busySentences,
  cancelActiveRun,
  isLiveRun,
} from "@/server/runs/active-runs";
import { deleteComment, editComment } from "@/server/review/edit";
import {
  startReviewJob,
  type ReviewDeps,
  type ReviewJobInput,
  type StartedJob,
} from "@/server/review/run";
import { readRunStatus } from "@/server/review/status";
import {
  fakeCommand,
  useFake,
  type FakeSession,
} from "../support/fake-session";
import {
  git,
  makeWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";
import { realSinceLinesForTests } from "@/server/review/run";

// The review run end to end (specs/007-ai-review-line-comments/contracts/review-run.md): real git
// against a local bare repository, the stand-in copilot, and the test database. No GitHub, no network.

const db = getDb();
const SIGNED_IN = '{"loggedInUsers":[{"login":"tester"}]}';
const NODE = "PR_node_7";
const REF = { owner: "octo", repo: "world", number: 7 };

let world: World;
let fake: FakeSession;

const file = (
  filename: string,
  status: string,
  patch: string,
): RestFileItem => ({
  filename,
  status,
  additions: 1,
  deletions: 0,
  sha: "s".repeat(40),
  previous_filename: null,
  patch,
});

// What the world's PR really changes: a.txt line 2 added, b.txt added.
const A = file("a.txt", "modified", "@@ -1 +1,2 @@\n a\n+changed");
const B = file("b.txt", "added", "@@ -0,0 +1 @@\n+b");

const finding = (over: Record<string, unknown> = {}) => ({
  path: "a.txt",
  line: 2,
  side: "RIGHT",
  severity: "major",
  rule: "No changes",
  explanation: "Because.",
  comment: "Please do not change this.",
  suggestion: "kept",
  ...over,
});

const RULE_SET: RuleSetView = {
  id: 1,
  name: "General",
  enabled: true,
  scope: "all",
  version: 1,
  repos: [],
  rules: [
    {
      id: 1,
      title: "No changes",
      severity: "major",
      rationale: "Leave it as it is.",
      fileScope: [],
      goodExample: null,
      badExample: null,
      version: 1,
    },
  ],
};

type Script = { answer?: unknown; scenario?: string }[];

/** Deps whose Copilot is the stand-in; `script[i]` drives batch i (the answer or a scenario). */
function depsFor(
  script: Script,
  files: RestFileItem[] = [A, B],
  extra: Partial<ReviewDeps> = {},
  threads: ReviewThread[] = [],
): ReviewDeps & { calls: number } {
  let calls = 0;
  const deps: ReviewDeps & { calls: number } = {
    calls: 0,
    now: () => new Date(),
    fetchTarget: async () => ({
      kind: "open",
      target: targetFor(world),
      nodeId: NODE,
      authorLogin: "dev",
      viewerLogin: "me",
      isDraft: false,
      title: "A title",
      body: "A body",
    }),
    fetchFiles: async () => ({ files, truncated: false }),
    fetchThreads: async () => threads,
    ruleSets: async () => [RULE_SET],
    fetchContext: async () => ({ lastReview: null, sinceLastUsable: false }),
    sinceLines: async () => null,
    ensureWorktree: (folder, target, onProgress) =>
      ensureWorktree(folder, target, onProgress),
    startRun: (input) => {
      const step = script[Math.min(calls, script.length - 1)] ?? {};
      calls += 1;
      deps.calls = calls;
      if (step.answer !== undefined) {
        const answerFile = join(fake.dir, `answer-${calls}.txt`);
        writeFileSync(
          answerFile,
          typeof step.answer === "string"
            ? step.answer
            : JSON.stringify(step.answer),
        );
        fake.set({
          FAKE_COPILOT_ANSWER_FILE: answerFile,
          FAKE_COPILOT_SCENARIO: "answer",
        });
      }
      if (step.scenario) fake.set({ FAKE_COPILOT_SCENARIO: step.scenario });
      return startRun({
        ...input,
        copilotCommand: fakeCommand(),
        configText: SIGNED_IN,
      });
    },
    ...extra,
  };
  return deps;
}

const input = (over: Partial<ReviewJobInput> = {}): ReviewJobInput => ({
  nodeId: NODE,
  ref: REF,
  mode: "review",
  model: "test-model",
  reposFolder: world.reposFolder,
  ruleSetIds: [1],
  range: "whole",
  ...over,
});

async function run(
  deps: ReviewDeps,
  over: Partial<ReviewJobInput> = {},
): Promise<{ runId: number; row: typeof reviewRuns.$inferSelect }> {
  const started = (await startReviewJob(
    input(over),
    deps,
    db,
    isLiveRun,
  )) as StartedJob;
  expect("runId" in started).toBe(true);
  await started.done;
  const [row] = await db
    .select()
    .from(reviewRuns)
    .where(eq(reviewRuns.id, started.runId));
  return { runId: started.runId, row };
}

const commentsOf = () =>
  db.select().from(draftComments).orderBy(draftComments.id);

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  world = makeWorld();
  publishPullRef(world, 7, world.featSha);
});
afterAll(async () => {
  world.cleanup();
  await db.$client.end();
});
beforeEach(async () => {
  fake = useFake("answer");
  await db.execute(sql`delete from review_drafts`);
  await db.execute(sql`delete from review_runs`);
  await db.execute(sql`delete from activity_entries`);
});
afterEach(() => fake.restore());

describe("a review run", () => {
  it("keeps the valid findings, drops the one outside the diff and records the run", async () => {
    const deps = depsFor([
      {
        answer: {
          findings: [
            finding(),
            finding({ line: 40, comment: "outside" }),
            finding({
              path: "b.txt",
              line: 1,
              rule: null,
              suggestion: undefined,
            }),
          ],
        },
      },
    ]);
    const { row } = await run(deps);
    expect(row.status).toBe("done");
    expect(row.findingsKept).toBe(2);
    expect(row.findingsDropped).toBe(1);
    expect(row.dropped).toEqual([
      { path: "a.txt", line: 40, side: "RIGHT", reason: "line_not_in_diff" },
    ]);
    expect(row.headOid).toBe(world.featSha);
    expect(row.model).toBe("test-model");
    expect(row.noRules).toBe(false);
    expect(row.cliVersion).toBeTruthy();
    expect(row.batches).toBe(1);

    const comments = await commentsOf();
    expect(
      comments.map((c) => [
        c.path,
        c.line,
        c.source,
        c.ruleTitle,
        c.ruleSetName,
      ]),
    ).toEqual([
      ["a.txt", 2, "ai", "No changes", "General"],
      ["b.txt", 1, "ai", null, null],
    ]);
    expect(comments[0]).toMatchObject({
      runId: row.id,
      anchoredOid: world.featSha,
      originalBody: "Please do not change this.",
      suggestion: "kept",
      edited: false,
      severity: "major",
    });
    const [draft] = await db.select().from(reviewDrafts);
    expect(draft).toMatchObject({
      nodeId: NODE,
      mode: "review",
      state: "open",
    });
  });

  it("records the worktree it prepared in the activity log, once", async () => {
    // an earlier test left the worktree at this head: remove it so this run prepares it again
    const path = join(
      worktreesRoot(world.reposFolder),
      worktreeFolderName(targetFor(world)),
    );
    await discardWorktree(world.reposFolder, path);
    await run(depsFor([{ answer: { findings: [] } }]));
    const rows = await db.select().from(activityEntries);
    expect(rows.map((r) => r.kind)).toContain("worktree_prepared");
    expect(
      rows.every((r) => r.owner === "octo" && r.source.startsWith("run ")),
    ).toBe(true);
    await run(depsFor([{ answer: { findings: [] } }]));
    // the second run reuses the worktree at the same head: nothing new to record
    const again = await db.select().from(activityEntries);
    expect(again.filter((r) => r.kind === "worktree_prepared")).toHaveLength(1);
  });

  it("a structurally bad answer fails the batch and saves nothing", async () => {
    const { row } = await run(
      depsFor([{ answer: { findings: [finding({ severity: "huge" })] } }]),
    );
    expect(row.status).toBe("failed");
    expect(row.failureReason).toBe("invalid_output");
    expect(row.failedBatches).toHaveLength(1);
    expect(await commentsOf()).toHaveLength(0);
  });

  it("says nothing usable when every finding is outside the diff", async () => {
    const { row } = await run(
      depsFor([{ answer: { findings: [finding({ line: 99 })] } }]),
    );
    expect(row.status).toBe("failed");
    expect(row.failureReason).toBe("nothing_usable");
    expect(row.findingsDropped).toBe(1);
    expect(await commentsOf()).toHaveLength(0);
    const status = await readRunStatus(row.id, db);
    expect(status?.failure?.reason).toBe("nothing_usable");
  });

  it("a run that changes a file in the worktree fails the batch and keeps nothing", async () => {
    const { row } = await run(depsFor([{ scenario: "modify-file" }]));
    expect(row.status).toBe("failed");
    expect(row.failureReason).toBe("review_modified_files");
    expect(row.failureDetail).toContain("modified.txt");
    expect(await commentsOf()).toHaveLength(0);
    // The change is left for me to decide about; the next test starts from a clean worktree again.
    const root = worktreesRoot(world.reposFolder);
    for (const name of readdirSync(root))
      if (!name.endsWith(".lock")) git(join(root, name), "clean", "-fdq");
  });

  it("refuses a blank model before anything is started", async () => {
    const deps = depsFor([{ answer: { findings: [] } }]);
    const { row } = await run(deps, { model: "" });
    expect(row.status).toBe("failed");
    expect(row.failureReason).toBe("model_unavailable");
    expect(deps.calls).toBe(1);
    expect(fake.record()).toBeNull();
  });

  it("marks a finding that repeats another reviewer's thread", async () => {
    const thread: ReviewThread = {
      id: "THREAD_1",
      path: "a.txt",
      side: "right",
      line: 2,
      startLine: null,
      originalLine: 2,
      isResolved: false,
      isOutdated: false,
      resolvedBy: null,
      diffHunk: "",
      comments: [],
      commentsTotal: 0,
    };
    await run(
      depsFor([{ answer: { findings: [finding()] } }], [A, B], {}, [thread]),
    );
    expect((await commentsOf())[0].similarThreadId).toBe("THREAD_1");
  });

  it("applies no rule and says so when none is ticked", async () => {
    const { row } = await run(
      depsFor([{ answer: { findings: [finding()] } }]),
      { ruleSetIds: [] },
    );
    expect(row.noRules).toBe(true);
    // the model named a rule that was not applied: it is stored as general practice
    expect((await commentsOf())[0].ruleTitle).toBeNull();
  });

  it("does not add a finding twice when the run is repeated", async () => {
    const answerOnce = { answer: { findings: [finding()] } };
    await run(depsFor([answerOnce]));
    await run(depsFor([answerOnce]));
    expect(await commentsOf()).toHaveLength(1);
  });

  it("refuses a second run while one is running", async () => {
    const slow = depsFor([{ answer: { findings: [] } }]);
    const first = (await startReviewJob(
      input(),
      slow,
      db,
      isLiveRun,
    )) as StartedJob;
    const second = await startReviewJob(
      input(),
      depsFor([{ answer: { findings: [] } }]),
      db,
      isLiveRun,
    );
    expect(second).toMatchObject({ ok: false, code: "run_in_progress" });
    await first.done;
  });

  it("derives the mode from the author and refuses a mismatch", async () => {
    const refused = await startReviewJob(
      input({ mode: "self" }),
      depsFor([{}]),
      db,
      isLiveRun,
    );
    expect(refused).toMatchObject({ ok: false, code: "invalid_input" });
    const wrongNode = await startReviewJob(
      input({ nodeId: "PR_other" }),
      depsFor([{}]),
      db,
      isLiveRun,
    );
    expect(wrongNode).toMatchObject({ ok: false, code: "invalid_input" });
  });

  it("answers pr_ended for a merged PR and writes no run row", async () => {
    const deps = depsFor([{}], [A, B], {
      fetchTarget: async () => ({ kind: "ended", state: "merged" }),
    });
    expect(await startReviewJob(input(), deps, db, isLiveRun)).toMatchObject({
      ok: false,
      code: "pr_ended",
    });
    expect(await db.select().from(reviewRuns)).toHaveLength(0);
  });
});

describe("batches", () => {
  // Each file takes 60% of a batch, so no two fit together: three files, three batches.
  const big = (filename: string, status = "modified") =>
    file(
      filename,
      status,
      `@@ -1 +1,2 @@\n a\n+changed\n+${"x".repeat(Math.floor(BATCH_DIFF_CHARS * 0.6))}`,
    );
  const THREE = [big("a.txt"), big("b.txt", "added"), big("c.txt")];

  it("keeps the batches that worked when one fails, and names the failed files", async () => {
    const { row } = await run(
      depsFor(
        [
          { answer: { findings: [finding()] } },
          { answer: "this is not json at all" },
          { answer: { findings: [] } },
        ],
        THREE,
      ),
    );
    expect(row.batches).toBe(3);
    expect(row.status).toBe("done");
    expect(row.failedBatches).toEqual([
      { batch: 2, files: ["b.txt"], reason: "invalid_output" },
    ]);
    expect(await commentsOf()).toHaveLength(1);
  });

  it("stops on a cancel and keeps what the finished batches found", async () => {
    let runId = 0;
    const deps = depsFor(
      [
        { answer: { findings: [finding()] } },
        {
          answer: {
            findings: [finding({ path: "b.txt", line: 1, rule: null })],
          },
        },
        { answer: { findings: [] } },
      ],
      THREE,
    );
    const inner = deps.startRun;
    let n = 0;
    deps.startRun = (i) => {
      n += 1;
      if (n === 2) void cancelActiveRun(runId);
      return inner(i);
    };
    const started = (await startReviewJob(
      input(),
      deps,
      db,
      isLiveRun,
    )) as StartedJob;
    runId = started.runId;
    expect(busySentences()).toEqual(["AI review of octo/world#7"]);
    await started.done;
    expect(busySentences()).toEqual([]);
    const [row] = await db
      .select()
      .from(reviewRuns)
      .where(eq(reviewRuns.id, runId));
    expect(row.status).toBe("cancelled");
    expect(n).toBeLessThan(3);
    expect((await commentsOf()).length).toBeGreaterThanOrEqual(1);
  });

  it("limits the review to the files asked for", async () => {
    const deps = depsFor([{ answer: { findings: [] } }]);
    const { row } = await run(deps, { files: ["a.txt"] });
    expect(row.fileScope).toEqual(["a.txt"]);
    expect(deps.calls).toBe(1);
    const record = fake.record();
    expect(record?.promptFile).toBeTruthy();
  });
});

describe("an interrupted run", () => {
  it("is reported failed: interrupted when no handle of this process owns it", async () => {
    mkdirSync(world.reposFolder, { recursive: true });
    const [row] = await db
      .insert(reviewRuns)
      .values({
        nodeId: NODE,
        owner: "octo",
        repo: "world",
        number: 7,
        mode: "review",
        model: "m",
        headOid: world.featSha,
        baseOid: world.mainSha,
      })
      .returning();
    const status = await readRunStatus(row.id, db, () => false);
    expect(status).toMatchObject({ status: "failed" });
    expect(status?.failure?.reason).toBe("interrupted");
    const [after] = await db
      .select()
      .from(reviewRuns)
      .where(eq(reviewRuns.id, row.id));
    expect(after.status).toBe("failed");
  });
});

describe("only changes since my last review", () => {
  // The world's PR has two commits after main: "add b" (b.txt) and "change a" (a.txt line 2).
  const commits = () =>
    git(world.clone, "log", "--format=%H", world.featSha).split(/\r?\n/);
  const since = (commitId: string, usable = true) =>
    ({
      fetchContext: async () => ({
        lastReview: { id: 1, commitId, submittedAt: "2026-12-10T10:00:00Z" },
        sinceLastUsable: usable,
      }),
      sinceLines: realSinceLinesForTests,
    }) satisfies Partial<ReviewDeps>;

  it("keeps findings on lines changed since, drops the others as since_range, and records the commit", async () => {
    const lastOid = commits()[1]; // after "add b", before "change a"
    const deps = depsFor(
      [
        {
          answer: {
            findings: [
              finding(),
              finding({ path: "b.txt", line: 1, rule: null }),
            ],
          },
        },
      ],
      [A, B],
      since(lastOid),
    );
    const { row } = await run(deps, { range: "since_last" });
    expect(row.status).toBe("done");
    expect(row.range).toBe("since_last");
    expect(row.sinceOid).toBe(lastOid);
    expect(row.findingsKept).toBe(1);
    expect(row.dropped).toEqual([
      { path: "b.txt", line: 1, side: "RIGHT", reason: "since_range" },
    ]);
    expect((await commentsOf()).map((c) => c.path)).toEqual(["a.txt"]);
  });

  it("tells the model which lines changed since", async () => {
    const lastOid = commits()[1];
    await run(depsFor([{ answer: { findings: [] } }], [A, B], since(lastOid)), {
      range: "since_last",
    });
    const record = fake.record();
    expect(record?.promptFile).toBeTruthy();
  });

  it("fails clearly when the commit of my last review is not in the worktree", async () => {
    const { row } = await run(
      depsFor(
        [{ answer: { findings: [finding()] } }],
        [A, B],
        since("e".repeat(40)),
      ),
      { range: "since_last" },
    );
    expect(row.status).toBe("failed");
    expect(row.failureReason).toBe("since_missing");
    expect(await commentsOf()).toHaveLength(0);
    expect((await readRunStatus(row.id, db))?.failure?.reason).toBe(
      "since_missing",
    );
  });

  it("refuses to start when GitHub says that range cannot be offered", async () => {
    const refused = await startReviewJob(
      input({ range: "since_last" }),
      depsFor([{}], [A, B], since(commits()[1], false)),
      db,
      isLiveRun,
    );
    expect(refused).toMatchObject({ ok: false, code: "invalid_input" });
    expect(await db.select().from(reviewRuns)).toHaveLength(0);
  });
});

describe("starting the AI part over", () => {
  it("keeping does not re-add a deleted finding; starting over forgets deleted ones and keeps edited ones", async () => {
    await run(
      depsFor([
        {
          answer: {
            findings: [
              finding(),
              finding({ path: "b.txt", line: 1, rule: null }),
            ],
          },
        },
      ]),
    );
    const [first, second] = await commentsOf();
    await editComment(
      { id: second.id, expectedVersion: second.version, body: "My own words." },
      db,
    );
    await deleteComment(
      { id: first.id, expectedVersion: first.version, reason: "wrong" },
      db,
    );

    // keep earlier findings: the model is shown both, and neither is added again
    const keep = depsFor([
      {
        answer: {
          findings: [
            finding(),
            finding({ path: "b.txt", line: 1, rule: null }),
          ],
        },
      },
    ]);
    const prompts: string[] = [];
    const spy = (deps: ReviewDeps): ReviewDeps => ({
      ...deps,
      startRun: (i) => {
        prompts.push(i.prompt);
        return deps.startRun(i);
      },
    });
    await run(spy(keep));
    expect(prompts[0]).toContain("DELETED (wrong)");
    expect(prompts[0]).toContain("My own words.");
    expect(await commentsOf()).toHaveLength(2);

    // start over: the deleted one is gone and may be raised again, the edited one stays
    const over = depsFor([{ answer: { findings: [finding()] } }]);
    await run(spy(over), { restart: true });
    expect(prompts[1]).not.toContain("Earlier comments");
    const after = await commentsOf();
    expect(after.map((c) => c.state)).toEqual(["active", "active"]);
    expect(after[0].id).toBe(second.id);
    expect(after[1].id).not.toBe(first.id);
  });
});

describe("a self-review", () => {
  const mine = (over: Partial<ReviewDeps> = {}) =>
    depsFor([{ answer: { findings: [finding()] } }], [A, B], {
      fetchTarget: async () => ({
        kind: "open",
        target: targetFor(world),
        nodeId: NODE,
        authorLogin: "me",
        viewerLogin: "me",
        isDraft: false,
        title: "T",
        body: "B",
      }),
      ...over,
    });

  it("runs on my own PR, makes a self draft with no verdict, and refuses a review there", async () => {
    const { row } = await run(mine(), { mode: "self" });
    expect(row).toMatchObject({
      status: "done",
      mode: "self",
      findingsKept: 1,
    });
    const [draft] = await db.select().from(reviewDrafts);
    expect(draft).toMatchObject({ mode: "self", verdict: null, state: "open" });
    expect(await commentsOf()).toHaveLength(1);
    const refused = await startReviewJob(
      input({ mode: "review" }),
      mine(),
      db,
      isLiveRun,
    );
    expect(refused).toMatchObject({ ok: false, code: "invalid_input" });
  });
});

// ---- Feature 011: the issues stage (specs/011-linked-issues/contracts/run-and-prompt.md) ----

import { issueSnapshotSchema, type LoadedIssue } from "@/lib/issues/schema";
import { issueToMarkdown } from "@/lib/issues/markdown";
import type { StartRunInput } from "@/server/ai/copilot-run";
import { fetchLinkedIssues } from "@/server/issues";
import {
  fixtureCredentials,
  startJiraFixtureServer,
  type JiraFixtureServer,
} from "../support/jira-fixture-server";

describe("the issues stage", () => {
  const issueRecord = (
    key: string,
    over: Partial<LoadedIssue> = {},
  ): LoadedIssue => {
    const issue: LoadedIssue = {
      key,
      origin: "found",
      linkedFrom: null,
      type: "Test",
      status: "Open",
      resolution: null,
      summary: `Summary of ${key}`,
      labels: [],
      description: "Description.",
      comments: [],
      links: [],
      steps: null,
      sourceFiles: [],
      openDefect: false,
      markdown: "",
      ...over,
    };
    issue.markdown = issueToMarkdown(issue);
    return issue;
  };

  const TC = file("tc/ABC-7.tc", "added", "@@ -0,0 +1 @@\n+x");
  const OTHER = file("tc/OTH-3.tc", "added", "@@ -0,0 +1 @@\n+y");

  /** Deps with the issues stage on; `calls` records what each Copilot run was given. */
  function withIssues(
    files: RestFileItem[],
    load: () => Promise<{ issues: LoadedIssue[] }> = async () => ({
      issues: [],
    }),
    extra: Partial<ReviewDeps> = {},
  ) {
    const deps = depsFor([{ answer: { findings: [] } }], files, {
      linkedIssuesOn: async () => true,
      jiraBaseUrl: () => "https://jira.example.invalid",
      fetchIssues: async () => {
        deps.issueCalls += 1;
        const { issues } = await load();
        return { issues, failures: [], notices: [], leftOutLinked: 0 };
      },
      ...extra,
    }) as ReturnType<typeof depsFor> & {
      issueCalls: number;
      runs: StartRunInput[];
    };
    deps.issueCalls = 0;
    deps.runs = [];
    const inner = deps.startRun;
    deps.startRun = (runInput) => {
      deps.runs.push(runInput);
      return inner(runInput);
    };
    return deps;
  }

  const abc = () => [
    issueRecord("ABC-7", { sourceFiles: ["tc/ABC-7.tc"] }),
    issueRecord("AUTO-9", {
      origin: "linked",
      type: "Bug",
      openDefect: true,
      linkedFrom: { key: "ABC-7", relation: "is blocked by" },
      sourceFiles: ["tc/ABC-7.tc"],
    }),
  ];

  it("loads the issues a changed file name holds, saves them on the run and hands them to Copilot as files", async () => {
    const deps = withIssues([TC], async () => ({ issues: abc() }));
    const { row } = await run(deps);
    expect(row.status).toBe("done");
    expect(deps.issueCalls).toBe(1);
    const snapshot = issueSnapshotSchema.parse(row.linkedIssues);
    expect(snapshot.found.map((f) => [f.key, f.sources])).toEqual([
      ["ABC-7", ["tc/ABC-7.tc"]],
    ]);
    expect(snapshot.issues.map((i) => i.key)).toEqual(["ABC-7", "AUTO-9"]);
    expect(snapshot.jiraBaseUrl).toBe("https://jira.example.invalid");
    expect(deps.runs[0].files?.map((f) => f.name)).toEqual([
      "issues/AUTO-9.md",
      "issues/ABC-7.md",
    ]);
    expect(deps.runs[0].prompt).toContain("OPEN DEFECT");
    expect(fake.record()!.issueFiles["issues/ABC-7.md"]).toContain(
      "# ABC-7 · Test · Open",
    );
  });

  it("finds a key in the title when no file name has one, and then no file is tied to it", async () => {
    const deps = withIssues(
      [A],
      async () => ({ issues: [issueRecord("TTL-5")] }),
      {
        fetchTarget: async () => ({
          kind: "open",
          target: targetFor(world),
          nodeId: NODE,
          authorLogin: "dev",
          viewerLogin: "me",
          isDraft: false,
          title: "Maintain (TTL-5): things",
          body: "B",
        }),
      },
    );
    const { row } = await run(deps);
    expect(issueSnapshotSchema.parse(row.linkedIssues).found[0]).toMatchObject({
      key: "TTL-5",
      sources: ["title"],
    });
    expect(deps.runs[0].files?.map((f) => f.name)).toEqual(["issues/TTL-5.md"]);
  });

  it("gives each batch only the issues tied to its files plus those tied to none", async () => {
    const deps = withIssues(
      [TC, OTHER],
      async () => ({
        issues: [
          ...abc(),
          issueRecord("OTH-3", { sourceFiles: ["tc/OTH-3.tc"] }),
          issueRecord("UNT-1"),
        ],
      }),
      { batchDiffChars: 1 },
    );
    const { row } = await run(deps);
    expect(row.batches).toBe(2);
    expect(deps.runs.map((r) => r.files?.map((f) => f.name).sort())).toEqual([
      ["issues/ABC-7.md", "issues/AUTO-9.md", "issues/UNT-1.md"],
      ["issues/OTH-3.md", "issues/UNT-1.md"],
    ]);
  });

  it("does not search or call Jira on a repository where the feature is off", async () => {
    const deps = withIssues([TC], async () => ({ issues: abc() }), {
      linkedIssuesOn: async () => false,
    });
    const { row } = await run(deps);
    expect(row.status).toBe("done");
    expect(deps.issueCalls).toBe(0);
    expect(row.linkedIssues).toBeNull();
    expect(deps.runs[0].files).toBeUndefined();
  });

  it("does nothing when Jira is not set up, even on a ticked repository", async () => {
    const deps = withIssues([TC], async () => ({ issues: abc() }), {
      jiraBaseUrl: () => null,
    });
    const { row } = await run(deps);
    expect(deps.issueCalls).toBe(0);
    expect(row.linkedIssues).toBeNull();
  });

  it("saves an empty snapshot and never calls Jira when no key is found", async () => {
    const deps = withIssues([A], async () => ({ issues: abc() }));
    const { row } = await run(deps);
    expect(deps.issueCalls).toBe(0);
    expect(issueSnapshotSchema.parse(row.linkedIssues)).toMatchObject({
      found: [],
      issues: [],
    });
  });

  it("a retry copies the parent's issues as stored and never calls Jira, also when the parent stored none", async () => {
    const first = withIssues([TC], async () => ({ issues: abc() }));
    const parent = await run(first);
    expect(first.issueCalls).toBe(1);

    const again = withIssues([TC], async () => ({ issues: [] }));
    const retried = await run(again, { retryOf: parent.runId });
    expect(again.issueCalls).toBe(0);
    expect(retried.row.linkedIssues).toEqual(parent.row.linkedIssues);
    expect(again.runs[0].files?.map((f) => f.name).sort()).toEqual([
      "issues/ABC-7.md",
      "issues/AUTO-9.md",
    ]);

    const none = await run(
      withIssues([TC], async () => ({ issues: abc() }), {
        linkedIssuesOn: async () => false,
      }),
    );
    const retriedNone = withIssues([TC], async () => ({ issues: abc() }));
    const second = await run(retriedNone, { retryOf: none.runId });
    expect(retriedNone.issueCalls).toBe(0);
    expect(second.row.linkedIssues).toBeNull();
  });

  describe("when Jira misbehaves the review still runs", () => {
    let jira: JiraFixtureServer;
    beforeAll(async () => {
      jira = await startJiraFixtureServer();
    });
    afterAll(() => jira.close());
    afterEach(() => {
      jira.mode = "ok";
      jira.delays.length = 0;
      jira.requests.length = 0;
    });

    const realLoad = (budgetMs?: number) => ({
      fetchIssues: ({
        found,
        signal,
      }: {
        found: Parameters<typeof fetchLinkedIssues>[0]["found"];
        signal: AbortSignal;
      }) =>
        fetchLinkedIssues(
          { found: [...found], signal, budgetMs },
          { credentials: fixtureCredentials(jira.url) },
        ),
    });

    it("goes on after the budget when Jira is too slow, keeping nothing it did not get", async () => {
      jira.delays.push({ match: /./, ms: 3000 });
      const deps = withIssues(
        [file("tc/ABC-7.tc", "added", "@@ -0,0 +1 @@\n+x")],
        undefined,
        realLoad(300),
      );
      const started = Date.now();
      const { row } = await run(deps);
      expect(Date.now() - started).toBeLessThan(15_000);
      expect(row.status).toBe("done");
      const snapshot = issueSnapshotSchema.parse(row.linkedIssues);
      expect(snapshot.issues).toEqual([]);
      expect(snapshot.failures).toMatchObject([
        { key: "ABC-7", reason: "timed_out" },
      ]);
      expect(snapshot.notices).toEqual(["timed_out"]);
      expect(deps.calls).toBeGreaterThan(0); // Copilot ran
    });

    it("loads what Jira knows when one key is unknown, hides that key, and stores no credential anywhere", async () => {
      const logged: string[] = [];
      const spies = (["log", "error", "warn"] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation((...args) => {
          logged.push(JSON.stringify(args));
        }),
      );
      const ghost = file("tc/GHO-1.tc", "added", "@@ -0,0 +1 @@\n+z");
      const deps = withIssues([TC, ghost], undefined, realLoad());
      const { runId, row } = await run(deps);
      spies.forEach((spy) => spy.mockRestore());
      expect(row.status).toBe("done");
      const snapshot = issueSnapshotSchema.parse(row.linkedIssues);
      expect(snapshot.issues.map((i) => i.key)).toEqual([
        "ABC-7",
        "AUTO-9",
        "DEF-12",
      ]);
      expect(snapshot.failures).toEqual([
        { key: "GHO-1", reason: "not_found", origin: "found", silent: true },
      ]);
      expect(deps.runs[0].files?.map((f) => f.name).sort()).toEqual([
        "issues/ABC-7.md",
        "issues/AUTO-9.md",
        "issues/DEF-12.md",
      ]);
      const status = await readRunStatus(runId, db, () => false);
      expect(status?.issues?.failed).toEqual([]); // the unknown key is not shown (FR-009)
      const everything = JSON.stringify([row, status]) + logged.join("\n");
      expect(everything).not.toContain("fixture-token-not-a-secret");
      expect(everything).not.toContain("reviewer@example.invalid");
    });

    it("goes on with one notice when Jira rejects the login", async () => {
      jira.mode = "unauthorized";
      const deps = withIssues([TC], undefined, realLoad());
      const { row } = await run(deps);
      expect(row.status).toBe("done");
      expect(issueSnapshotSchema.parse(row.linkedIssues).notices).toEqual([
        "unauthorized",
      ]);
      expect(deps.runs[0].files).toBeUndefined();
    });

    it("goes on, with no issues saved, when fetchIssues throws", async () => {
      const deps = withIssues([TC], undefined, {
        fetchIssues: async () => {
          throw new Error("boom with secret-value");
        },
      });
      const { row } = await run(deps);
      expect(row.status).toBe("done");
      expect(row.linkedIssues).toBeNull();
    });

    it("ends the run as cancelled when it is cancelled in the issues stage, before Copilot starts", async () => {
      jira.delays.push({ match: /./, ms: 5000 });
      const deps = withIssues([TC], undefined, realLoad());
      const started = (await startReviewJob(
        input(),
        deps,
        db,
        isLiveRun,
      )) as StartedJob;
      await new Promise((r) => setTimeout(r, 400));
      await cancelActiveRun(started.runId);
      await started.done;
      const [row] = await db
        .select()
        .from(reviewRuns)
        .where(eq(reviewRuns.id, started.runId));
      expect(row.status).toBe("cancelled");
      expect(deps.calls).toBe(0);
    });
  });
});
