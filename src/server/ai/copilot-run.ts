import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";
import { basename, dirname, join } from "node:path";
import {
  classifyEnd,
  parseEvent,
  summariseEvents,
  type RunEvent,
} from "@/lib/ai/classify";
import { fail, type AiFailure } from "@/lib/ai/failures";
import { clampLimits, QUICK_MS, type Limits } from "@/lib/ai/limits";
import { PROMPT_FILE_NAME, buildRunArgs } from "@/lib/ai/run-args";
import { isSafeIssueFileName } from "@/lib/issues/markdown";
import type { AiRunMeta, AiRunResult, RunKind, Worktree } from "@/lib/ai/types";
import {
  checkCopilot,
  commandFor,
  type CopilotCommand,
} from "@/server/ai/copilot-check";
import type { Anchors, PartitionOptions } from "@/lib/ai/anchor";
import { extractAnswer, validateAnswer } from "@/server/ai/answer";
import { computeAnchors } from "@/server/ai/diff";
import { git } from "@/server/ai/git";
import { killTree, spawnSafe } from "@/server/ai/process-tree";
import { acquireRunLock } from "@/server/ai/run-lock";
import { WORKTREES_DIR, managedWorktreeClone } from "@/server/ai/worktree";

// One non-interactive Copilot CLI run, in one worktree, with limits, cancel and a tree kill
// (spec FR-007 to FR-015; research R3, R5). The answer is not read here: `output` stays null until the
// answer module validates it (US3).

const EXIT_WAIT_MS = 5_000;

/** Per-run prompt folders live here, in the repos folder; the `.sanctum-` prefix keeps clone scans out. */
export const PROMPT_ROOT = ".sanctum-prompts";

export type StartRunInput = {
  worktree: Worktree;
  kind: RunKind;
  prompt: string;
  /** Always chosen by the caller: without one a machine with a custom provider cannot start a run. */
  model: string;
  limits?: Partial<Limits>;
  /** Progress only: an event is never data to trust. */
  onEvent?: (event: RunEvent) => void;
  /** Tests only: replaces the resolved executable. */
  copilotCommand?: CopilotCommand;
  /** Tests only: the text of Copilot's config. */
  configText?: string | null;
  /** The thread or finding ids sent in the prompt; a fix answer may only answer these. */
  refs?: string[];
  /** A review of the changes since my last review keeps only findings on lines changed since (feature 007). */
  partition?: PartitionOptions;
  /**
   * Feature 011: the linked-issue files written beside `prompt.md` in the run's own folder (deleted with it).
   * A name must be `issues/<KEY>.md`; the command line does not change.
   */
  files?: { name: string; text: string }[];
};

const MAX_RUN_FILES = 70;
const MAX_RUN_FILE_BYTES = 2 * 1024 * 1024;

export type RunHandle = { cancel(): Promise<void>; done: Promise<AiRunResult> };

type Stop = "timeout" | "idle" | "cancelled" | "output" | null;

async function statusEntries(path: string): Promise<Set<string> | null> {
  const result = await git(
    ["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    {
      cwd: path,
      timeoutMs: QUICK_MS,
      raw: true,
    },
  );
  if (!result.ok) return null;
  return new Set(result.stdout.split("\0").filter((entry) => entry !== ""));
}

const pathOf = (entry: string) => entry.slice(3);

export function startRun(input: StartRunInput): RunHandle {
  const state: { stop: Stop; kill: (() => void) | null } = {
    stop: null,
    kill: null,
  };
  const done = execute(input, state).catch((error): AiRunResult => ({
    ok: false,
    failure: fail("internal", String(error)),
    meta: baseMeta(input),
  }));
  return {
    done,
    async cancel() {
      if (state.stop === null) state.stop = "cancelled";
      state.kill?.();
      await done;
    },
  };
}

function baseMeta(input: StartRunInput): AiRunMeta {
  return {
    kind: input.kind,
    headOid: input.worktree.headOid,
    model: input.model ?? null,
    cliVersion: null,
    cliPath: null,
    startedAt: new Date().toISOString(),
    durationMs: 0,
    filesChanged: [],
    denied: [],
    worktreePath: input.worktree.path,
  };
}

async function execute(
  input: StartRunInput,
  state: { stop: Stop; kill: (() => void) | null },
): Promise<AiRunResult> {
  const meta = baseMeta(input);
  const started = Date.now();
  const finish = (
    failure: AiFailure | null,
    extra: Partial<AiRunMeta> = {},
    output: unknown = null,
  ): AiRunResult => {
    Object.assign(meta, extra, { durationMs: Date.now() - started });
    return failure ? { ok: false, failure, meta } : { ok: true, output, meta };
  };

  // 0. a model is always chosen; nothing is started, locked or written without one
  if (typeof input.model !== "string" || input.model.trim() === "")
    return finish(fail("model_unavailable", "no model was chosen"));

  // 1. only a worktree this app made, registered with its clone
  const worktreePath = input.worktree.path;
  const root = dirname(worktreePath);
  if (basename(root) !== WORKTREES_DIR)
    return finish(fail("worktree_not_managed", worktreePath));
  const managed = await managedWorktreeClone(dirname(root), worktreePath);
  if (!managed.ok) return finish(managed.failure);

  // 2. one run per PR
  const lock = await acquireRunLock(worktreePath, input.kind);
  if (!lock.ok) return finish(lock.failure);
  // The process tree is stopped on every way out of this function, including an exception.
  let running: { pid: number | undefined; closed: boolean } | null = null;
  // The prompt goes in a file in a folder made for this run (see run-args.ts), removed afterwards.
  const promptDir = join(
    dirname(root),
    PROMPT_ROOT,
    randomBytes(8).toString("hex"),
  );
  try {
    // 3. the executable, its version and its sign-in, without starting a session
    const options = {
      copilotCommand: input.copilotCommand,
      configText: input.configText,
    };
    const command = commandFor(options);
    if (!command.ok) return finish(command.failure);
    const check = await checkCopilot(options);
    if (!check.ok) return finish(check.failure);
    meta.cliVersion = check.value.version;
    meta.cliPath = check.value.path;
    if (!check.value.signedIn)
      return finish(
        fail("copilot_not_signed_in", "no sign-in in Copilot's config"),
      );

    // 4. a review run must start clean: it may change nothing, and changes are undone afterwards
    const before = await statusEntries(worktreePath);
    if (before === null)
      return finish(fail("internal", "git status failed in the worktree"));
    if (input.kind === "review" && before.size > 0)
      return finish(
        fail("worktree_dirty", [...before].slice(0, 20).map(pathOf).join(", ")),
      );

    let runArgs;
    try {
      const extra = input.files ?? [];
      if (
        extra.length > MAX_RUN_FILES ||
        extra.reduce((n, f) => n + Buffer.byteLength(f.text), 0) >
          MAX_RUN_FILE_BYTES ||
        !extra.every((f) => isSafeIssueFileName(f.name))
      )
        throw new Error("the linked-issue files are not usable");
      const promptFile = join(promptDir, PROMPT_FILE_NAME);
      runArgs = buildRunArgs(input.kind, {
        promptDir,
        promptFile,
        model: input.model,
      });
      await mkdir(promptDir, { recursive: true });
      await writeFile(promptFile, input.prompt, "utf8");
      if (extra.length > 0) {
        await mkdir(join(promptDir, "issues"), { recursive: true });
        for (const file of extra)
          await writeFile(join(promptDir, file.name), file.text, "utf8");
      }
    } catch (error) {
      return finish(fail("internal", String(error)));
    }
    const limits = clampLimits(input.limits);

    // 5. the process
    const events: RunEvent[] = [];
    let stderr = "";
    let bytes = 0;
    let spawnErrorCode: string | undefined;
    let exitCode: number | null = null;

    const child = (() => {
      try {
        return spawnSafe(
          command.value.file,
          [...command.value.prefix, ...runArgs.args],
          {
            cwd: worktreePath,
          },
        );
      } catch (error) {
        spawnErrorCode = (error as NodeJS.ErrnoException).code ?? "SPAWN";
        return null;
      }
    })();
    if (child === null)
      return finish(fail("copilot_not_installed", spawnErrorCode));

    running = { pid: child.pid, closed: false };
    const closed = new Promise<void>((resolve) => {
      let settled = false;
      const end = () => {
        if (!settled) {
          settled = true;
          if (running) running.closed = true;
          resolve();
        }
      };
      child.once("error", (error) => {
        spawnErrorCode = (error as NodeJS.ErrnoException).code ?? "SPAWN";
        end();
      });
      child.once("close", (code) => {
        exitCode = code;
        end();
      });
      // Streams can stay open if a grandchild outlives the child: do not wait for them for ever.
      child.once("exit", (code) => {
        exitCode = code;
        setTimeout(end, EXIT_WAIT_MS).unref();
      });
    });

    const stop = (reason: Exclude<Stop, null>) => {
      if (state.stop === null) state.stop = reason;
      void killTree(child.pid);
    };
    state.kill = () => stop("cancelled");
    if (state.stop === "cancelled") stop("cancelled"); // cancelled while preparing

    let idleTimer: NodeJS.Timeout | undefined;
    const arm = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => stop("idle"), limits.idleMs);
    };
    arm();
    const overall = setTimeout(() => stop("timeout"), limits.timeoutMs);

    const decoder = new StringDecoder("utf8");
    let pending = "";
    const handleLine = (line: string) => {
      const event = parseEvent(line);
      if (event) {
        events.push(event);
        input.onEvent?.(event);
      }
    };
    child.stdout?.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      arm();
      if (bytes > limits.maxOutputBytes) {
        pending = "";
        stop("output");
        return;
      }
      pending += decoder.write(chunk);
      let at = pending.indexOf("\n");
      while (at >= 0) {
        handleLine(pending.slice(0, at));
        pending = pending.slice(at + 1);
        at = pending.indexOf("\n");
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      arm();
      if (bytes > limits.maxOutputBytes) return void stop("output");
      stderr = (stderr + chunk.toString("utf8")).slice(-64 * 1024);
    });
    child.stdin?.on("error", () => undefined); // a child that never reads is not an error
    child.stdin?.end(); // nothing is ever sent on standard input

    await closed;
    clearTimeout(overall);
    clearTimeout(idleTimer);
    if (pending.trim() !== "") handleLine(pending);
    // Anything the child left running is stopped with it.
    if (state.stop === null) void killTree(child.pid);

    // 6. what changed in the worktree, and the end of the run
    const summary = summariseEvents(events);
    const after = await statusEntries(worktreePath);
    const changed = new Set<string>();
    for (const entry of after ?? [])
      if (!before.has(entry)) changed.add(pathOf(entry));
    for (const file of summary.filesModified ?? [])
      changed.add(file.replace(/\\/g, "/"));
    const filesChanged = [...changed].sort();

    let failure: AiFailure | null = null;
    if (state.stop === "timeout" || state.stop === "idle")
      failure = fail(
        "timeout",
        state.stop === "idle"
          ? `no output for ${limits.idleMs} ms`
          : `over ${limits.timeoutMs} ms`,
      );
    else if (state.stop === "cancelled") failure = fail("cancelled");
    else if (state.stop === "output")
      failure = fail("output_too_large", `over ${limits.maxOutputBytes} bytes`);
    else failure = classifyEnd({ exitCode, stderr, events, spawnErrorCode });

    if (input.kind === "review" && filesChanged.length > 0) {
      // A review run changes nothing: undo whatever it did, in this worktree only.
      await git(["checkout", "--", "."], {
        cwd: worktreePath,
        timeoutMs: QUICK_MS,
      });
      await git(["clean", "-fd"], { cwd: worktreePath, timeoutMs: QUICK_MS });
      if (failure === null)
        failure = fail(
          "review_modified_files",
          filesChanged.slice(0, 20).join(", "),
        );
    } else if (failure && filesChanged.length > 0) {
      failure = { ...failure, changed: "worktree" };
    }

    // 7. the answer: read, checked against the schema and the diff, or a classified failure. A review
    // run that changed files has already failed above, and that failure wins over any output.
    let output: unknown = null;
    if (failure === null) {
      const text = extractAnswer(events);
      if (text === null) {
        failure = fail("no_usable_output", "no assistant message with content");
      } else {
        let anchors: Anchors | undefined;
        if (input.kind === "review") {
          const computed = await computeAnchors(
            input.worktree,
            input.worktree.target,
          );
          if (!computed.ok) failure = computed.failure;
          else anchors = computed.value;
        }
        if (failure === null) {
          const validated = await validateAnswer(input.kind, text, {
            worktree: input.worktree,
            anchors,
            filesChanged,
            refs: input.refs,
            partition: input.partition,
          });
          if (validated.ok) output = validated.value;
          else
            failure =
              filesChanged.length > 0 && input.kind === "fix"
                ? { ...validated.failure, changed: "worktree" }
                : validated.failure;
        }
      }
    }

    return finish(
      failure,
      {
        model: summary.model ?? input.model ?? null,
        cliVersion: summary.cliVersion ?? meta.cliVersion,
        filesChanged: input.kind === "review" ? [] : filesChanged,
        denied: summary.denied,
      },
      output,
    );
  } finally {
    await rm(promptDir, { recursive: true, force: true }).catch(
      () => undefined,
    );
    state.kill = null;
    const left = running as { pid: number | undefined; closed: boolean } | null;
    if (left && !left.closed) await killTree(left.pid);
    await lock.value();
  }
}
