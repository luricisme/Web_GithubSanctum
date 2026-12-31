import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { startRun, type StartRunInput } from "@/server/ai/copilot-run";
import { ensureWorktree } from "@/server/ai/worktree";
import type { Worktree } from "@/lib/ai/types";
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

// US3 end to end: a run's answer is read from the events, checked against the schema and the PR's diff,
// and returned as data or as a classified failure (T051, T052).

const SIGNED_IN = '{"loggedInUsers":[{"login":"tester"}]}';
let world: World;
let worktree: Worktree;
let fake: FakeSession;

beforeAll(async () => {
  world = makeWorld();
  publishPullRef(world, 7, world.featSha);
  const made = await ensureWorktree(world.reposFolder, targetFor(world));
  if (!made.ok) throw new Error(made.failure.reason);
  worktree = made.value;
});
afterAll(() => world.cleanup());
beforeEach(() => {
  fake = useFake("answer");
});
afterEach(() => {
  fake.restore();
  git(worktree.path, "checkout", "--", ".");
  git(worktree.path, "clean", "-fdq");
});

const finding = (over: Record<string, unknown> = {}) => ({
  path: "a.txt",
  line: 2,
  side: "RIGHT",
  severity: "minor",
  rule: null,
  explanation: "Because.",
  comment: "Please change.",
  ...over,
});
const answer = (text: string) => {
  const file = join(fake.dir, "answer.txt");
  writeFileSync(file, text);
  fake.set({ FAKE_COPILOT_ANSWER_FILE: file });
};
const run = (over: Partial<StartRunInput> = {}) =>
  startRun({
    worktree,
    kind: "review",
    prompt: "p",
    model: "test-model",
    copilotCommand: fakeCommand(),
    configText: SIGNED_IN,
    ...over,
  }).done;
const why = (r: Awaited<ReturnType<typeof run>>) =>
  r.ok ? "ok" : r.failure.reason;

describe("a review run's answer", () => {
  it("O1 returns the validated findings as data", async () => {
    answer(
      JSON.stringify({
        findings: [finding(), finding({ path: "b.txt", line: 1 })],
        summary: "two",
      }),
    );
    const result = await run();
    expect(why(result)).toBe("ok");
    expect(
      result.ok && (result.output as { findings: unknown[] }).findings,
    ).toHaveLength(2);
  });

  it("accepts the JSON inside a code fence and rejects it with prose around it", async () => {
    answer(JSON.stringify({ findings: [finding()] }));
    fake.set({ FAKE_COPILOT_SCENARIO: "answer-fenced" });
    expect(why(await run())).toBe("ok");
    fake.set({ FAKE_COPILOT_SCENARIO: "answer-prose" });
    const prose = await run();
    expect(why(prose)).toBe("invalid_output");
    expect(prose.ok === false && prose.failure.detail).toMatch(
      /not one valid JSON value/,
    );
  });

  it("O3 rejects bad JSON, truncated JSON, wrong types and an unknown severity with a specific reason", async () => {
    for (const [text, rule] of [
      ["not json at all", /not one valid JSON value/],
      [
        JSON.stringify({ findings: [finding()] }).slice(0, 30),
        /not one valid JSON value/,
      ],
      [
        JSON.stringify({ findings: [finding({ line: "2" })] }),
        /findings\.0\.line: invalid_type/,
      ],
      [
        JSON.stringify({ findings: [finding({ severity: "huge" })] }),
        /findings\.0\.severity/,
      ],
    ] as const) {
      answer(text);
      const result = await run();
      expect(why(result)).toBe("invalid_output");
      expect(result.ok === false && result.failure.detail).toMatch(rule);
    }
  });

  it("O4 drops a path outside the worktree, a file the PR did not change and a line that is not in the diff, and keeps the rest (feature 007, research R4)", async () => {
    for (const [f, reason] of [
      [finding({ path: "../outside.txt" }), "path_unsafe"],
      [finding({ path: "C:\\Windows\\win.ini" }), "path_unsafe"],
      [finding({ path: "README.md", line: 1 }), "path_not_in_pr"],
      [finding({ line: 40 }), "line_not_in_diff"],
    ] as const) {
      // one good finding beside the bad one: the good one stays
      answer(
        JSON.stringify({ findings: [f, finding({ path: "b.txt", line: 1 })] }),
      );
      const result = await run();
      expect(why(result)).toBe("ok");
      const output = result.ok
        ? (result.output as {
            findings: { path: string }[];
            dropped: { reason: string }[];
          })
        : null;
      expect(output?.findings.map((x) => x.path)).toEqual(["b.txt"]);
      expect(output?.dropped.map((d) => d.reason)).toEqual([reason]);
    }
  });

  it("O4b a structurally bad finding still rejects the whole answer", async () => {
    answer(
      JSON.stringify({ findings: [finding(), finding({ severity: "huge" })] }),
    );
    const result = await run();
    expect(why(result)).toBe("invalid_output");
  });

  it("O5 a run with no answer is no_usable_output, not a timeout or a sign-in problem", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "no-message" });
    const result = await run();
    expect(why(result)).toBe("no_usable_output");
  });

  it("review_modified_files wins over a valid answer, and the change is left in place", async () => {
    answer(JSON.stringify({ findings: [finding()] }));
    fake.set({ FAKE_COPILOT_SCENARIO: "modify-file" });
    const result = await run();
    expect(why(result)).toBe("review_modified_files");
    expect(existsSync(join(worktree.path, "modified.txt"))).toBe(true);
  });

  it("does not read the answer of a run that timed out or failed", async () => {
    answer(JSON.stringify({ findings: [finding()] }));
    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    expect(
      why(await run({ limits: { timeoutMs: 1_000, idleMs: 60_000 } })),
    ).toBe("timeout");
    fake.set({ FAKE_COPILOT_SCENARIO: "fail" });
    expect(why(await run())).toBe("copilot_failed");
  }, 30_000);

  it("leaves no prompt folder and no change behind", async () => {
    answer(JSON.stringify({ findings: [finding()] }));
    await run();
    const root = join(world.reposFolder, ".sanctum-prompts");
    expect(existsSync(root) ? readdirSync(root) : []).toEqual([]);
    expect(git(worktree.path, "status", "--porcelain")).toBe("");
  });
});

describe("a fix run's answer", () => {
  const proposal = (over: Record<string, unknown> = {}) => ({
    ref: "thread:t1",
    explanation: "Fixed.",
    reply: "Changed it.",
    noChangeNeeded: false,
    edits: [{ path: "a.txt", find: "a", replace: "b" }],
    ...over,
  });

  it("returns the validated proposals and leaves the worktree clean", async () => {
    writeFileSync(join(worktree.path, "tracked-check.txt"), "x");
    git(worktree.path, "clean", "-fdq");
    answer(
      JSON.stringify({
        proposals: [
          proposal({ edits: [{ path: "nope.txt", create: "new" }] }),
          {
            ref: "thread:t2",
            explanation: "Fine as is.",
            noChangeNeeded: true,
            reply: "Intended.",
          },
        ],
      }),
    );
    const result = await run({ kind: "fix", refs: ["thread:t1", "thread:t2"] });
    expect(why(result)).toBe("ok");
    const output = result.ok
      ? (result.output as { proposals: unknown[] })
      : null;
    expect(output?.proposals).toHaveLength(2);
    expect(result.meta.filesChanged).toEqual([]);
    expect(existsSync(join(worktree.path, "nope.txt"))).toBe(false);
    expect(git(worktree.path, "status", "--porcelain")).toBe("");
  });

  it("rejects a ref that was not sent", async () => {
    answer(JSON.stringify({ proposals: [proposal({ ref: "thread:t9" })] }));
    const result = await run({ kind: "fix", refs: ["thread:t1"] });
    expect(result.ok === false && result.failure.detail).toMatch(
      /not one of the ids/,
    );
  });

  it("fails a run whose model changed a file, and leaves the change in place", async () => {
    answer(JSON.stringify({ proposals: [proposal()] }));
    fake.set({ FAKE_COPILOT_SCENARIO: "modify-file" });
    const result = await run({ kind: "fix", refs: ["thread:t1"] });
    expect(why(result)).toBe("review_modified_files");
    expect(existsSync(join(worktree.path, "modified.txt"))).toBe(true);
  });
});
