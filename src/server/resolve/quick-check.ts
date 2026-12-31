import { eq } from "drizzle-orm";
import { QUICK_CHECK_BYTES, QUICK_CHECK_MS } from "@/lib/ai/limits";
import { redactText } from "@/lib/ai/redact";
import type { Worktree } from "@/lib/ai/types";
import type { QuickCheckView } from "@/lib/resolve/actions";
import { killTree, spawnSafe } from "@/server/ai/process-tree";
import { acquireRunLock } from "@/server/ai/run-lock";
import { WorktreeBusyError } from "@/server/busy";
import { now as clockNow } from "@/server/clock";
import { resolveQuickChecks } from "@/server/db/schema";
import { recordActivity } from "@/server/activity/record";
import {
  readQuickCheck,
  resolveQuickCheck,
} from "@/server/settings/quick-check";
import { combinedDiff } from "./apply";
import type { Db } from "./store";

// The quick check (specs/009-resolve-comments-flow/research.md R8): the repository's own command, run in the
// PR's worktree ONLY when I press the button. It is a program with arguments (no shell), under a time limit and
// an output limit, with the app's secrets out of its environment. A failure is shown and never blocks anything.

const TAIL = 64 * 1024;

export type QuickCheckResult = {
  status: "passed" | "failed" | "timed_out";
  outputTail: string;
  exitCode: number | null;
  durationMs: number;
};

export type QuickCheckLimits = { timeoutMs: number; maxBytes: number };
const LIMITS: QuickCheckLimits = {
  timeoutMs: QUICK_CHECK_MS,
  maxBytes: QUICK_CHECK_BYTES,
};

/** Runs a resolved command in the worktree. Never throws; a program that cannot start is a failed check. */
export function runCommand(
  file: string,
  args: string[],
  cwd: string,
  limits: QuickCheckLimits = LIMITS,
): Promise<QuickCheckResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    let child;
    try {
      // DATABASE_URL is the app's own; a project command has no use for it.
      child = spawnSafe(file, args, { cwd, env: { DATABASE_URL: "" } });
    } catch (error) {
      resolve({
        status: "failed",
        outputTail: redactText(`could not start: ${String(error)}`, TAIL),
        exitCode: null,
        durationMs: Date.now() - started,
      });
      return;
    }
    let tail = "";
    let bytes = 0;
    let stopped: "time" | "size" | null = null;
    let finished = false;
    const push = (chunk: Buffer) => {
      bytes += chunk.length;
      tail = (tail + chunk.toString("utf8")).slice(-TAIL * 2);
      if (bytes > limits.maxBytes && stopped === null) {
        stopped = "size";
        void killTree(child.pid);
      }
    };
    child.stdout?.on("data", push);
    child.stderr?.on("data", push);
    child.stdin?.on("error", () => undefined);
    child.stdin?.end();
    const timer = setTimeout(() => {
      stopped ??= "time";
      void killTree(child.pid);
    }, limits.timeoutMs);
    const finish = (exitCode: number | null, note = "") => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const text = redactText(tail.slice(-TAIL), TAIL);
      const suffix =
        stopped === "size"
          ? `\n[stopped: more than ${Math.round(limits.maxBytes / 1024 / 1024)} MiB of output]`
          : stopped === "time"
            ? `\n[stopped: longer than ${Math.round(limits.timeoutMs / 1000)} seconds]`
            : "";
      resolve({
        status:
          stopped === "time"
            ? "timed_out"
            : exitCode === 0 && stopped === null
              ? "passed"
              : "failed",
        outputTail: text + suffix + note,
        exitCode,
        durationMs: Date.now() - started,
      });
    };
    child.once("error", (error) =>
      finish(null, `\n[could not start: ${error.message}]`),
    );
    child.once("close", (code) => finish(code));
  });
}

export type QuickCheckOutcome =
  | { ok: true; view: QuickCheckView }
  | { ok: false; reason: "not_configured" | "cannot_start"; message: string };

type CheckInput = {
  nodeId: string;
  owner: string;
  repo: string;
  number: number;
};

type CannotStart = Extract<QuickCheckOutcome, { ok: false }>;

/**
 * Checks that the command can start and takes the worktree lock, then runs it. `done` settles when the result is
 * stored and the lock is free again.
 */
export async function startQuickCheck(
  db: Db,
  input: CheckInput,
  worktree: Pick<Worktree, "path">,
  limits: QuickCheckLimits = LIMITS,
): Promise<{ ok: true; done: Promise<QuickCheckView> } | CannotStart> {
  const text = await readQuickCheck(input.owner, input.repo);
  if (text === null)
    return {
      ok: false,
      reason: "not_configured",
      message: "No quick check is set for this repository.",
    };
  const command = resolveQuickCheck(text);
  if (!command.ok)
    return { ok: false, reason: "cannot_start", message: command.error };
  const lock = await acquireRunLock(worktree.path, "check");
  if (!lock.ok) throw new WorktreeBusyError(lock.failure.message);
  const done = runAndStore(db, input, worktree, command, limits).finally(
    lock.value,
  );
  return { ok: true, done };
}

/** Runs the repository's quick check on the worktree and stores the result with the worktree's fingerprint. */
export async function runQuickCheck(
  db: Db,
  input: CheckInput,
  worktree: Pick<Worktree, "path">,
  limits: QuickCheckLimits = LIMITS,
): Promise<QuickCheckOutcome> {
  const started = await startQuickCheck(db, input, worktree, limits);
  return started.ok ? { ok: true, view: await started.done } : started;
}

async function runAndStore(
  db: Db,
  input: CheckInput,
  worktree: Pick<Worktree, "path">,
  command: { file: string; args: string[] },
  limits: QuickCheckLimits,
): Promise<QuickCheckView> {
  const before = (await combinedDiff(worktree, [])).fingerprint;
  const result = await runCommand(
    command.file,
    command.args,
    worktree.path,
    limits,
  );
  const at = clockNow();
  const values = {
    status: result.status,
    outputTail: result.outputTail,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
    fingerprint: before,
    ranAt: at,
  };
  await db
    .insert(resolveQuickChecks)
    .values({ nodeId: input.nodeId, ...values })
    .onConflictDoUpdate({ target: resolveQuickChecks.nodeId, set: values });
  await recordActivity(db, {
    kind: "quick_check",
    owner: input.owner,
    repo: input.repo,
    number: input.number,
    what: "Ran the quick check",
    where: `${input.owner}/${input.repo}#${input.number}`,
    source: "user",
    detail: { status: result.status, durationMs: result.durationMs },
    result: result.status === "passed" ? "ok" : "failed",
    at,
  });
  return {
    configured: true,
    status: result.status,
    outputTail: result.outputTail,
    durationMs: result.durationMs,
    ranAt: at.toISOString(),
    outOfDate: false,
    running: false,
  };
}

/** The panel's view of the stored result: out of date when the worktree is not what the check ran on. */
export async function quickCheckView(
  db: Db,
  nodeId: string,
  configured: boolean,
  currentFingerprint: string | null,
): Promise<QuickCheckView> {
  const [row] = await db
    .select()
    .from(resolveQuickChecks)
    .where(eq(resolveQuickChecks.nodeId, nodeId));
  if (!row)
    return {
      configured,
      status: null,
      outputTail: "",
      durationMs: 0,
      ranAt: null,
      outOfDate: false,
      running: false,
    };
  return {
    configured,
    status: row.status as QuickCheckView["status"],
    outputTail: row.outputTail,
    durationMs: row.durationMs,
    ranAt: row.ranAt.toISOString(),
    outOfDate:
      currentFingerprint !== null && currentFingerprint !== row.fingerprint,
    running: false,
  };
}
