import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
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
import { isAlive } from "@/server/ai/process-tree";
import { discardWorktree, ensureWorktree } from "@/server/ai/worktree";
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
  snapshot,
  targetFor,
  type World,
} from "../support/git-fixtures";

const SIGNED_IN = '{"loggedInUsers":[{"login":"tester"}]}';
const TOKENS = [
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
  "COPILOT_GITHUB_TOKEN",
  "COPILOT_PROVIDER_API_KEY",
  "COPILOT_PROVIDER_BEARER_TOKEN",
];

let world: World;
let first: Worktree;
let second: Worktree;
let fake: FakeSession;

beforeAll(async () => {
  world = makeWorld();
  publishPullRef(world, 7, world.featSha);
  publishPullRef(world, 8, world.featSha);
  const a = await ensureWorktree(world.reposFolder, targetFor(world));
  const b = await ensureWorktree(
    world.reposFolder,
    targetFor(world, { number: 8 }),
  );
  if (!a.ok || !b.ok) throw new Error("worktree setup failed");
  first = a.value;
  second = b.value;
});
afterAll(() => world.cleanup());
beforeEach(() => {
  fake = useFake("answer");
});
afterEach(() => {
  fake.restore();
  for (const w of [first, second]) {
    git(w.path, "checkout", "--", ".");
    git(w.path, "clean", "-fdq");
  }
});

const run = (over: Partial<StartRunInput> = {}) =>
  startRun({
    worktree: first,
    kind: "review",
    prompt: "do the thing",
    model: "test-model",
    copilotCommand: fakeCommand(),
    configText: SIGNED_IN,
    ...over,
  });

/** A fix run's answer must have the fix shape; an empty list of proposals is a valid one. */
const fixAnswer = () => {
  const file = join(fake.dir, "fix-answer.txt");
  writeFileSync(file, '{"proposals":[]}');
  fake.set({ FAKE_COPILOT_ANSWER_FILE: file });
};

const waitUntilDead = async (pid: number, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!isAlive(pid)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return !isAlive(pid);
};
const reason = (r: Awaited<ReturnType<typeof run>["done"]>) =>
  r.ok ? "ok" : r.failure.reason;

describe("a run in a worktree", () => {
  it("R1 runs non-interactively with the worktree as its working folder", async () => {
    const result = await run().done;
    expect(result.ok).toBe(true);
    const record = fake.record()!;
    expect(record.cwd.toLowerCase()).toBe(first.path.toLowerCase());
    expect(record.stdin).toBe(""); // stdin was closed: no prompt, no keyboard
    expect(record.argv[0]).toBe("-p");
    expect(record.promptFile).toBe("do the thing");
  });

  it("removes the run's prompt folder afterwards, whatever way the run ended", async () => {
    const root = join(world.reposFolder, ".sanctum-prompts");
    const left = () => (existsSync(root) ? readdirSync(root) : []);
    await run().done;
    expect(left()).toEqual([]);
    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    await run({ limits: { timeoutMs: 1_000, idleMs: 60_000 } }).done;
    expect(left()).toEqual([]);
    const handle = run({ limits: { timeoutMs: 60_000, idleMs: 60_000 } });
    await new Promise((r) => setTimeout(r, 800));
    await handle.cancel();
    expect(left()).toEqual([]);
  }, 30_000);

  it("fails the run, without starting it, when the repos folder path cannot be given on a command line", async () => {
    const odd = join(world.root, "odd&name");
    mkdirSync(join(odd, ".sanctum-worktrees"), { recursive: true });
    // A worktree under a folder whose path has a character a batch file would reinterpret.
    const made = await ensureWorktree(odd, targetFor(world, { number: 9 }));
    if (!made.ok) return; // git may refuse such a path first; either way nothing runs
    publishPullRef(world, 9, world.featSha);
    const result = await run({ worktree: made.value }).done;
    expect(reason(result)).toBe("internal");
    expect(fake.record()).toBeNull();
  });

  it("R2 passes the per-kind tool flags", async () => {
    await run({ kind: "review" }).done;
    expect(fake.record()!.argv).toEqual(
      expect.arrayContaining([
        "--deny-tool=write",
        "--deny-tool=shell",
        "--allow-tool=read",
      ]),
    );
    await run({ kind: "fix" }).done;
    const fix = fake.record()!.argv;
    expect(fix).toContain("--deny-tool=write");
    expect(fix).not.toContain("--allow-tool=write");
    expect(fix).toContain("--deny-tool=shell");
  });

  it("R12 every result, ok or failed, carries the run's metadata", async () => {
    fake.set({ FAKE_COPILOT_VERSION: "1.0.130" });
    const ok = await run({ model: "gpt-x" }).done;
    expect(ok.ok).toBe(true);
    for (const result of [
      ok,
      await run({ worktree: { ...first, path: join(world.root, "nowhere") } })
        .done,
    ]) {
      expect(result.meta).toMatchObject({
        kind: "review",
        headOid: first.headOid,
        startedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
        durationMs: expect.any(Number),
        filesChanged: expect.any(Array),
        denied: expect.any(Array),
      });
      expect(result.meta.worktreePath).toBeTruthy();
    }
    expect(ok.meta.model).toBe("gpt-x");
    expect(ok.meta.cliVersion).toBe("1.0.130");
    expect(ok.meta.cliPath).toBe(process.execPath);
  });

  it("reports a denied permission request without failing the run", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "deny-tool" });
    const result = await run().done;
    expect(result.ok).toBe(true);
    expect(result.meta.denied).toEqual([
      expect.objectContaining({
        tool: "view",
        argument: expect.stringContaining("win.ini"),
      }),
    ]);
  });

  it("refuses a folder that is not a worktree this app made", async () => {
    const outside = join(world.root, "outside");
    mkdirSync(outside);
    const result = await run({ worktree: { ...first, path: outside } }).done;
    expect(reason(result)).toBe("worktree_not_managed");
    expect(fake.record()).toBeNull();
    const clone = await run({ worktree: { ...first, path: world.clone } }).done;
    expect(reason(clone)).toBe("worktree_not_managed");
  });
});

describe("limits and cancel", () => {
  it("R4 a hung run ends as a timeout", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    const started = Date.now();
    const result = await run({ limits: { timeoutMs: 1_500, idleMs: 60_000 } })
      .done;
    expect(reason(result)).toBe("timeout");
    expect(Date.now() - started).toBeLessThan(15_000);
  });

  it("R4 the whole process tree is gone within 10 s (SC-004)", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "ignore-stdin-spawn-child" });
    const result = await run({ limits: { timeoutMs: 1_500, idleMs: 60_000 } })
      .done;
    expect(reason(result)).toBe("timeout");
    const pid = Number(readFileSync(fake.pidfile, "utf8"));
    expect(pid).toBeGreaterThan(0);
    expect(await waitUntilDead(pid, 10_000)).toBe(true);
  }, 30_000);

  it("R5 cancel stops the run promptly, and a second cancel is harmless", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "ignore-stdin-spawn-child" });
    const handle = run({ limits: { timeoutMs: 120_000, idleMs: 120_000 } });
    await new Promise((r) => setTimeout(r, 1_500));
    const started = Date.now();
    await handle.cancel();
    await handle.cancel();
    const result = await handle.done;
    expect(reason(result)).toBe("cancelled");
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(
      await waitUntilDead(Number(readFileSync(fake.pidfile, "utf8")), 10_000),
    ).toBe(true);
  }, 40_000);

  it("R8 a silent run ends through the idle limit", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    const result = await run({ limits: { timeoutMs: 60_000, idleMs: 800 } })
      .done;
    expect(reason(result)).toBe("timeout");
    expect(result.ok === false && result.failure.detail).toMatch(/no output/);
  });

  it("R8 a run that keeps printing still ends at the overall limit", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "slow-drip" });
    const result = await run({ limits: { timeoutMs: 1_500, idleMs: 60_000 } })
      .done;
    expect(reason(result)).toBe("timeout");
    expect(result.ok === false && result.failure.detail).toMatch(/over/);
  });

  it("R9 a huge output ends as output_too_large with the process gone", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "huge-line" });
    const before = process.memoryUsage().rss;
    const result = await run({
      limits: { maxOutputBytes: 2 * 1024 * 1024, timeoutMs: 30_000 },
    }).done;
    expect(reason(result)).toBe("output_too_large");
    expect(process.memoryUsage().rss - before).toBeLessThan(300 * 1024 * 1024);
  }, 40_000);
});

describe("failures before and during a run", () => {
  it("R7a not installed: a program that does not exist", async () => {
    const result = await run({
      copilotCommand: {
        file: join(world.root, "no-such-copilot.exe"),
        args: [],
      },
    }).done;
    expect(reason(result)).toBe("copilot_not_installed");
  });

  it("R7b not signed in: the CLI says so, or its config shows no sign-in", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "not-signed-in" });
    expect(reason(await run().done)).toBe("copilot_not_signed_in");
    fake.set({ FAKE_COPILOT_SCENARIO: "answer" });
    const noLogin = await run({ configText: "{}" }).done;
    expect(reason(noLogin)).toBe("copilot_not_signed_in");
  });

  it("R7f a run without a model is refused before anything starts", async () => {
    for (const model of ["", "  ", undefined as unknown as string]) {
      const result = await run({ model }).done;
      expect(reason(result)).toBe("model_unavailable");
      expect(result.ok === false && result.failure.detail).toBe(
        "no model was chosen",
      );
    }
    expect(fake.record()).toBeNull();
  });

  it("R7c an unknown model fails fast", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "unknown-model" });
    const result = await run({ model: "not-a-real-model" }).done;
    expect(reason(result)).toBe("model_unavailable");
    expect(result.meta.filesChanged).toEqual([]);
  });

  it("R7d a CLI older than the proven version", async () => {
    fake.set({ FAKE_COPILOT_VERSION: "1.0.100" });
    expect(reason(await run().done)).toBe("copilot_too_old");
    expect(fake.record()).toBeNull(); // no session was started
  });

  it("R7e a sign-in lost in the middle of a run ends as not signed in and does not hang", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "signed-out-midrun" });
    const started = Date.now();
    expect(reason(await run().done)).toBe("copilot_not_signed_in");
    expect(Date.now() - started).toBeLessThan(15_000);
  });

  it("another non-zero exit is copilot_failed", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "fail" });
    const result = await run().done;
    expect(reason(result)).toBe("copilot_failed");
    expect(result.ok === false && result.failure.detail).toMatch(/boom/);
  });
});

describe("what a run may change", () => {
  it("R6 leaves every clone untouched; only the worktree may differ", async () => {
    const before = snapshot(world.clone);
    fixAnswer();
    fake.set({ FAKE_COPILOT_SCENARIO: "modify-file" });
    const fix = await run({ kind: "fix" }).done;
    expect(reason(fix)).toBe("review_modified_files");
    expect(existsSync(join(first.path, "modified.txt"))).toBe(true);
    expect(snapshot(world.clone)).toEqual(before);
  });

  it("a review run that changed a file fails, the change is left in place and no findings are kept", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "modify-file" });
    const result = await run({ kind: "review" }).done;
    expect(reason(result)).toBe("review_modified_files");
    expect(existsSync(join(first.path, "modified.txt"))).toBe(true);
    expect(result.ok === false && result.failure.detail).toContain(
      "modified.txt",
    );
  });

  it("a review run does not start on a worktree with uncommitted changes (it could not undo its own)", async () => {
    writeFileSync(join(first.path, "mine.txt"), "my work\n");
    const result = await run({ kind: "review" }).done;
    expect(reason(result)).toBe("worktree_dirty");
    expect(fake.record()).toBeNull();
    expect(readFileSync(join(first.path, "mine.txt"), "utf8")).toBe(
      "my work\n",
    );
  });

  it("a fix run is read-only like a review: it does not start on a dirty worktree and keeps the user's changes", async () => {
    writeFileSync(join(first.path, "mine.txt"), "my work\n");
    fixAnswer();
    const result = await run({ kind: "fix" }).done;
    expect(reason(result)).toBe("worktree_dirty");
    expect(fake.record()).toBeNull();
    expect(readFileSync(join(first.path, "mine.txt"), "utf8")).toBe(
      "my work\n",
    );
  });

  it("a fix run that changed a file fails and the change stays", async () => {
    fixAnswer();
    fake.set({ FAKE_COPILOT_SCENARIO: "modify-file" });
    const result = await run({ kind: "fix" }).done;
    expect(reason(result)).toBe("review_modified_files");
    expect(git(first.path, "status", "--porcelain")).toContain("modified.txt");
  });
});

describe("edits I make while a run is working", () => {
  it.each([
    ["a cancel", { timeoutMs: 30_000, idleMs: 60_000 }, true],
    ["a timeout", { timeoutMs: 2_500, idleMs: 60_000 }, false],
  ])("survive %s", async (_name, limits, cancel) => {
    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    const handle = run({ limits });
    await new Promise((r) => setTimeout(r, 1_000));
    writeFileSync(join(first.path, "mine.txt"), "my work\n");
    if (cancel) await handle.cancel();
    const result = await handle.done;
    expect(result.ok).toBe(false);
    expect(readFileSync(join(first.path, "mine.txt"), "utf8")).toBe(
      "my work\n",
    );
  });
});

describe("one run per PR", () => {
  it("R10 a second run for the same PR is refused at once; a different PR runs alongside", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    const a = run({ limits: { timeoutMs: 2_500, idleMs: 60_000 } });
    await new Promise((r) => setTimeout(r, 800));
    const started = Date.now();
    const same = await run({ limits: { timeoutMs: 2_500, idleMs: 60_000 } })
      .done;
    expect(reason(same)).toBe("run_in_progress");
    expect(Date.now() - started).toBeLessThan(2_000);
    const other = run({
      worktree: second,
      limits: { timeoutMs: 1_500, idleMs: 60_000 },
    });
    const results = await Promise.all([a.done, other.done]);
    expect(results.map(reason)).toEqual(["timeout", "timeout"]);
    // The lock is released: a new run for the first PR can start.
    fake.set({ FAKE_COPILOT_SCENARIO: "answer" });
    expect(reason(await run().done)).toBe("ok");
  }, 40_000);

  it("a worktree cannot be discarded during a run", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "hang" });
    const handle = run({ limits: { timeoutMs: 30_000, idleMs: 60_000 } });
    await new Promise((r) => setTimeout(r, 800));
    const refused = await discardWorktree(world.reposFolder, first.path);
    expect(refused.ok === false && refused.failure.reason).toBe(
      "run_in_progress",
    );
    await handle.cancel();
  }, 40_000);
});

describe("credentials", () => {
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    for (const name of TOKENS) {
      saved[name] = process.env[name];
      process.env[name] = `secret-for-${name}`;
    }
  });
  afterEach(() => {
    for (const name of TOKENS) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });

  it("R11 no token variable reaches the child and no argument looks like a token", async () => {
    const result = await run({ prompt: "review this" }).done;
    expect(result.ok).toBe(true);
    const record = fake.record()!;
    expect(record.tokenVarsPresent).toEqual([]);
    expect(record.argv.join(" ")).not.toMatch(
      /gh[pousr]_|github_pat_|Bearer |secret-for-/,
    );
    expect(JSON.stringify(result)).not.toMatch(/secret-for-/);
  });
});

describe("feature 011: linked-issue files", () => {
  const files = [
    { name: "issues/ABC-7.md", text: "# ABC-7 · Test · Open\n" },
    { name: "issues/AUTO-9.md", text: "# AUTO-9 · Bug · Open\n" },
  ];

  it("writes the files beside prompt.md while the run is alive, with the same arguments, and removes them", async () => {
    await run().done;
    const plainArgs = fake.record()!.argv;
    const result = await run({ files }).done;
    expect(result.ok).toBe(true);
    const record = fake.record()!;
    expect(record.issueFiles).toEqual({
      "issues/ABC-7.md": files[0].text,
      "issues/AUTO-9.md": files[1].text,
    });
    // the prompt folder differs between runs; every other argument is the same
    const strip = (argv: string[]) =>
      argv.map((a) => (a.includes(".sanctum-prompts") ? "<dir>" : a));
    expect(strip(record.argv)).toEqual(strip(plainArgs));
    const root = join(world.reposFolder, ".sanctum-prompts");
    expect(existsSync(root) ? readdirSync(root) : []).toEqual([]);
  });

  it("fails as internal, before writing anything, for a name outside issues/<KEY>.md", async () => {
    for (const name of ["issues/../x.md", "x.md", "issues/abc-7.md"]) {
      const result = await run({ files: [{ name, text: "x" }] }).done;
      expect(reason(result)).toBe("internal");
      expect(fake.record()).toBeNull();
    }
  });

  it("fails as internal for more than 70 files or more than 2 MB", async () => {
    const tooMany = Array.from({ length: 71 }, (_, i) => ({
      name: `issues/ABC-${i + 1}.md`,
      text: "x",
    }));
    expect(reason(await run({ files: tooMany }).done)).toBe("internal");
    const tooBig = [
      { name: "issues/ABC-1.md", text: "x".repeat(2 * 1024 * 1024 + 1) },
    ];
    expect(reason(await run({ files: tooBig }).done)).toBe("internal");
    expect(fake.record()).toBeNull();
  });
});
