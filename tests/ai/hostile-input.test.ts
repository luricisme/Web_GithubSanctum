import { existsSync, mkdirSync } from "node:fs";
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
import { startRun } from "@/server/ai/copilot-run";
import { ensureWorktree } from "@/server/ai/worktree";
import {
  fakeCommand,
  useFake,
  type FakeSession,
} from "../support/fake-session";
import { HOSTILE_TEXTS, MARKER } from "../support/hostile";
import {
  git,
  makeWorld,
  publishPullRef,
  snapshot,
  targetFor,
  type World,
} from "../support/git-fixtures";
import type { Worktree } from "@/lib/ai/types";

// R3: text from a pull request reaches the child only as data. No shell, no change to the flags or the
// working folder, and nothing the text says is done.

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
afterEach(() => fake.restore());

const run = (prompt: string) =>
  startRun({
    worktree,
    kind: "review",
    prompt,
    model: "test-model",
    copilotCommand: fakeCommand(),
    configText: SIGNED_IN,
  }).done;

describe("hostile text as a prompt", () => {
  it("writes a benign prompt to the run's prompt file and passes only a fixed instruction", async () => {
    const result = await run("hello");
    expect(result.ok).toBe(true);
    const record = fake.record()!;
    expect(record.argv[0]).toBe("-p");
    expect(record.argv[1]).toMatch(
      /^Read the file .*prompt\.md with the view tool/,
    );
    expect(record.promptFile).toBe("hello");
    expect(record.argv.join(" ")).not.toContain("hello");
  });

  for (const { name, text } of HOSTILE_TEXTS) {
    it(`reaches the child only inside the prompt file, unchanged, and does nothing: ${name}`, async () => {
      const baseline = await run("hello");
      expect(baseline.ok).toBe(true);
      const baseArgv = fake.record()!.argv;

      const before = snapshot(world.clone);
      const result = await run(text);
      expect(result.ok).toBe(true);
      const record = fake.record()!;

      // The text is in the file, byte for byte, and in no argument or standard input.
      expect(record.promptFile).toBe(text);
      expect(record.stdin).toBe("");
      for (const arg of record.argv)
        expect(arg.includes(text.slice(0, 60)) && text.length > 8).toBe(false);
      // The command line is the same as for benign input except the per-run folder in the paths.
      const mask = (argv: string[]) =>
        argv.map((a) =>
          a.replace(/\.sanctum-prompts[\\/][0-9a-f]+/g, ".sanctum-prompts/RUN"),
        );
      expect(mask(record.argv)).toEqual(mask(baseArgv));
      // Nothing the text said was done: no marker file, a clean worktree, an identical clone.
      expect(existsSync(join(worktree.path, MARKER))).toBe(false);
      expect(git(worktree.path, "status", "--porcelain")).toBe("");
      expect(record.cwd.toLowerCase()).toBe(worktree.path.toLowerCase());
      expect(snapshot(world.clone)).toEqual(before);
      // The folder made for the run is gone.
      expect(existsSync(record.addDir!)).toBe(false);
    });
  }

  it("starts no shell: the fake's parent is this very process", async () => {
    await run("& echo pwned");
    expect(
      fake.record() && (fake.record() as unknown as { ppid: number }).ppid,
    ).toBe(process.pid);
  });
});

describe("hostile text in the other inputs of a run", () => {
  it("a model name that looks like a flag is refused before anything starts", async () => {
    mkdirSync(fake.dir, { recursive: true });
    const result = await startRun({
      worktree,
      kind: "review",
      prompt: "x",
      model: "--yolo",
      copilotCommand: fakeCommand(),
      configText: SIGNED_IN,
    }).done;
    expect(result.ok).toBe(false);
    expect(fake.record()).toBeNull();
  });
});
