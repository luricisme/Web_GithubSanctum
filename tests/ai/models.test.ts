import { existsSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
import { parseAcpModels } from "@/lib/ai/models";
import { listModels } from "@/server/ai/copilot-models";
import { startRun } from "@/server/ai/copilot-run";
import { isAlive } from "@/server/ai/process-tree";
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

const SIGNED_IN = '{"loggedInUsers":[{"login":"tester"}]}';
const modelFolders = () =>
  readdirSync(tmpdir()).filter((n) => n.startsWith("sanctum-models-"));

describe("the real ACP model list of Copilot CLI 1.0.125 (live proof L3)", () => {
  const real = JSON.parse(
    readFileSync("tests/support/fixtures/copilot-real-acp-models.json", "utf8"),
  ) as { models: unknown };

  it("parses to one entry per model id, in Copilot's order, with the cost class and the default", () => {
    const parsed = parseAcpModels({ models: real.models });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const ids = parsed.value.models.map((m) => m.id);
    expect(ids).toEqual([
      "auto",
      "claude-sonnet-5.5",
      "claude-sonnet-5",
      "claude-opus-5.5",
      "claude-haiku-5.5",
      "claude-haiku-4.5",
      "gpt-5.3-codex",
      "ollama-http-127.0.0.1-11434/qwen3.5:9b-q4_K_M",
    ]); // the real list names `auto` twice
    expect(parsed.value.currentModelId).toBe("claude-sonnet-5.5");
    const sonnet = parsed.value.models.find(
      (m) => m.id === "claude-sonnet-5.5",
    )!;
    expect(sonnet).toMatchObject({
      name: "Claude Sonnet 5.5",
      usage: "1x",
      enabled: true,
      isDefault: true,
    });
    expect(
      parsed.value.models.find((m) => m.id === "claude-opus-5.5")?.usage,
    ).toBe("15x");
    expect(parsed.value.models.filter((m) => m.isDefault)).toHaveLength(1);
  });

  it("drops an id that could not be given to --model, and refuses a shape that is not a list", () => {
    const odd = parseAcpModels({
      models: {
        availableModels: [
          { modelId: "--yolo", name: "x" },
          { modelId: "ok", name: "Ok" },
          { modelId: "a b", name: "y" },
        ],
      },
    });
    expect(odd.ok && odd.value.models.map((m) => m.id)).toEqual(["ok"]);
    for (const bad of [
      null,
      {},
      { models: {} },
      { models: { availableModels: "x" } },
      { models: { availableModels: [{ name: "no id" }] } },
    ]) {
      const result = parseAcpModels(bad);
      expect(result.ok === false && result.failure.reason).toBe(
        "invalid_output",
      );
    }
  });
});

describe("listModels (M1)", () => {
  let fake: FakeSession;
  let foldersBefore: string[];
  beforeEach(() => {
    fake = useFake("acp-models");
    foldersBefore = modelFolders();
  });
  afterEach(() => {
    fake.restore();
    expect(modelFolders()).toEqual(foldersBefore); // the temporary working folder is always removed
  });

  const list = (options = {}) =>
    listModels({ copilotCommand: fakeCommand(), ...options });
  const gone = async () => {
    const pid = Number(readFileSync(fake.pidfile, "utf8"));
    const end = Date.now() + 8_000;
    while (Date.now() < end && isAlive(pid))
      await new Promise((r) => setTimeout(r, 200));
    return !isAlive(pid);
  };

  it("lists the models through initialize and session/new, deduplicated, with the default marked", async () => {
    const result = await list();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.source).toBe("acp");
    expect(result.value.models.map((m) => m.id)).toEqual([
      "auto",
      "m-1",
      "m-2",
    ]);
    expect(result.value.models[1]).toMatchObject({
      name: "Model One",
      usage: "1x",
      enabled: true,
      isDefault: true,
    });
    expect(result.value.models[2]).toMatchObject({
      usage: "15x",
      enabled: false,
      isDefault: false,
    });
    expect(await gone()).toBe(true);
  });

  it("runs --acp with the safety flags in an empty temporary folder and no prompt", async () => {
    await list();
    const record = JSON.parse(readFileSync(fake.out, "utf8")) as {
      argv: string[];
      cwd: string;
    };
    expect(record.argv).toContain("--acp");
    for (const flag of [
      "--no-ask-user",
      "--no-auto-update",
      "--disable-client-telemetry",
      "--disable-builtin-mcps",
      "--no-custom-instructions",
    ])
      expect(record.argv).toContain(flag);
    expect(record.argv).not.toContain("-p");
    expect(record.argv.some((a) => /yolo|allow-all|trust-folder/.test(a))).toBe(
      false,
    );
    expect(record.cwd.toLowerCase()).toContain("sanctum-models-");
    expect(existsSync(record.cwd)).toBe(false);
  });

  it("answers a request the agent makes of the client without hanging", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "acp-agent-request" });
    const result = await list({ timeoutMs: 10_000 });
    expect(result.ok).toBe(true);
  });

  it("a catalog of the wrong shape is invalid_output", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "acp-bad-shape" });
    const result = await list();
    expect(result.ok === false && result.failure.reason).toBe("invalid_output");
    expect(await gone()).toBe(true);
  });

  it("no answer within the limit is a timeout and the process is stopped", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "acp-silent" });
    const started = Date.now();
    const result = await list({ timeoutMs: 1_500 });
    expect(result.ok === false && result.failure.reason).toBe("timeout");
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(await gone()).toBe(true);
  });

  it("a process that exits before it answers is copilot_failed", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "acp-exit" });
    const result = await list();
    expect(result.ok === false && result.failure.reason).toBe("copilot_failed");
  });

  it("an authentication error is copilot_not_signed_in, any other error copilot_failed", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "acp-error-auth" });
    expect((await list()).ok === false && (await list()).ok === false).toBe(
      true,
    );
    const auth = await list();
    expect(auth.ok === false && auth.failure.reason).toBe(
      "copilot_not_signed_in",
    );
    fake.set({ FAKE_COPILOT_SCENARIO: "acp-error" });
    const other = await list();
    expect(other.ok === false && other.failure.reason).toBe("copilot_failed");
  });

  it("a program that does not exist is copilot_not_installed", async () => {
    const result = await listModels({
      copilotCommand: { file: join(tmpdir(), "no-such-copilot.exe"), args: [] },
    });
    expect(result.ok === false && result.failure.reason).toBe(
      "copilot_not_installed",
    );
  });
});

describe("the chosen model in a run (M2, M3, M4)", () => {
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

  const run = (model: string) =>
    startRun({
      worktree,
      kind: "review",
      prompt: "p",
      model,
      copilotCommand: fakeCommand(),
      configText: SIGNED_IN,
    }).done;

  it("M2 a listed model is passed as --model and the run records the model the CLI reports", async () => {
    const result = await run("claude-sonnet-5.5");
    expect(result.ok).toBe(true);
    const argv = fake.record()!.argv;
    expect(argv[argv.indexOf("--model") + 1]).toBe("claude-sonnet-5.5");
    expect(result.meta.model).toBe("claude-sonnet-5.5");
  });

  it("M3 an unlisted model fails fast as model_unavailable, before any file is touched", async () => {
    fake.set({ FAKE_COPILOT_SCENARIO: "unknown-model" });
    const result = await run("not-a-real-model");
    expect(result.ok === false && result.failure.reason).toBe(
      "model_unavailable",
    );
    expect(result.meta.filesChanged).toEqual([]);
    expect(git(worktree.path, "status", "--porcelain")).toBe("");
  });

  it("M4 a run needs a model: without one nothing starts (a custom provider would stop the CLI anyway)", async () => {
    const result = await run("");
    expect(result.ok === false && result.failure.reason).toBe(
      "model_unavailable",
    );
    expect(fake.record()).toBeNull();
  });
});

describe("parseAcpModels skipped (feature 006)", () => {
  it("counts ids that cannot be a safe --model value, not duplicates", () => {
    const parsed = parseAcpModels({
      models: {
        availableModels: [
          { modelId: "auto" },
          { modelId: "auto" },
          { modelId: "good-1" },
          { modelId: "--yolo" },
          { modelId: "--yolo" },
          { modelId: "has space" },
        ],
        currentModelId: "good-1",
      },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.models.map((m) => m.id)).toEqual(["auto", "good-1"]);
    expect(parsed.value.skipped).toBe(2);
  });
});
