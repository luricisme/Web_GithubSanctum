import { fail, type AiFailure } from "@/lib/ai/failures";
import type { DeniedTool } from "@/lib/ai/types";

// Turning what a Copilot CLI run printed and how it ended into one reason from the closed set
// (contracts/failure-taxonomy.md, "Classification sources"). Pure. The event names follow what
// probes P2 and P3 and live proof L2 observed.

/** The version this app was proven with; an older one is `copilot_too_old`. */
export const MIN_COPILOT_VERSION = "1.0.121";

export type RunEvent = {
  type: string;
  data?: Record<string, unknown>;
  [key: string]: unknown;
};

export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    v
      .split(/[-+]/)[0]
      .split(".")
      .map((n) => Number.parseInt(n, 10) || 0);
  const left = parts(a);
  const right = parts(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

export function isTooOld(version: string): boolean {
  return compareVersions(version, MIN_COPILOT_VERSION) < 0;
}

/** One line of JSONL, or null when it is not an event object (kept as plain output by the caller). */
export function parseEvent(line: string): RunEvent | null {
  const text = line.trim();
  if (!text.startsWith("{")) return null;
  try {
    const value = JSON.parse(text) as unknown;
    if (
      typeof value === "object" &&
      value !== null &&
      typeof (value as RunEvent).type === "string"
    )
      return value as RunEvent;
  } catch {
    // not JSON
  }
  return null;
}

const str = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

export type RunSummary = {
  model: string | null;
  cliVersion: string | null;
  denied: DeniedTool[];
  /** Files the CLI says it modified, from its `result` event, or null when it said nothing. */
  filesModified: string[] | null;
  resultExitCode: number | null;
  /** Text of every `session.error`. */
  errors: string[];
};

type ToolCall = { tool: string; argument?: string };

function describeArguments(args: unknown): string | undefined {
  if (typeof args !== "object" || args === null) return undefined;
  const record = args as Record<string, unknown>;
  const value = record.path ?? record.command ?? record.url ?? record.pattern;
  return typeof value === "string" ? value : undefined;
}

export function summariseEvents(events: RunEvent[]): RunSummary {
  const summary: RunSummary = {
    model: null,
    cliVersion: null,
    denied: [],
    filesModified: null,
    resultExitCode: null,
    errors: [],
  };
  const calls = new Map<string, ToolCall>();
  for (const event of events) {
    const data = event.data ?? {};
    if (event.type === "session.start") {
      summary.model = str(data.selectedModel) ?? summary.model;
      summary.cliVersion = str(data.copilotVersion) ?? summary.cliVersion;
    } else if (event.type === "session.error") {
      const message = str(data.message);
      if (message) summary.errors.push(message);
    } else if (event.type === "tool.execution_start") {
      const id = str(data.toolCallId);
      if (id)
        calls.set(id, {
          tool: str(data.toolName) ?? "unknown",
          argument: describeArguments(data.arguments),
        });
    } else if (event.type === "tool.execution_complete") {
      // Live proof L2: a request outside the allowlist ends as success false with error.code "denied".
      // (A tool that does not exist ends with error.code "failure" and is not a denial.)
      const error = data.error as { code?: unknown } | undefined;
      if (data.success === false && error?.code === "denied") {
        const call = calls.get(str(data.toolCallId) ?? "");
        summary.denied.push({
          tool: call?.tool ?? "unknown",
          argument: call?.argument,
          at: str(event.timestamp) ?? "",
        });
      }
    } else if (event.type === "result") {
      if (typeof event.exitCode === "number")
        summary.resultExitCode = event.exitCode;
      const usage = event.usage as
        { codeChanges?: { filesModified?: unknown } } | undefined;
      const files = usage?.codeChanges?.filesModified;
      if (Array.isArray(files))
        summary.filesModified = files.filter(
          (f): f is string => typeof f === "string",
        );
    }
  }
  return summary;
}

export type EndInfo = {
  exitCode: number | null;
  stderr: string;
  events: RunEvent[];
  /** `ENOENT` and friends when the program could not start. */
  spawnErrorCode?: string;
};

/**
 * The reason a finished run failed, or null when it did not fail. Timeouts, cancels and output
 * limits are decided by the runner before this is called.
 */
export function classifyEnd(info: EndInfo): AiFailure | null {
  if (info.spawnErrorCode === "ENOENT" || info.spawnErrorCode === "EACCES")
    return fail("copilot_not_installed", info.spawnErrorCode);
  const summary = summariseEvents(info.events);
  for (const message of summary.errors) {
    if (/Model "[^"]*" is not available/i.test(message))
      return fail("model_unavailable", message);
  }
  if (
    /No supported model available/i.test(info.stderr) &&
    summary.errors.length === 0
  )
    return fail("copilot_not_signed_in", "No supported model available");
  const exit = info.exitCode ?? summary.resultExitCode;
  if (exit !== 0) {
    const excerpt = [...summary.errors, info.stderr]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 400);
    return fail("copilot_failed", `exit ${exit ?? "unknown"}: ${excerpt}`);
  }
  return null;
}
