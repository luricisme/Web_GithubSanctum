import { QUICK_MS } from "@/lib/ai/limits";
import { redactText } from "@/lib/ai/redact";
import {
  killTree,
  resolveExecutable,
  spawnSafe,
} from "@/server/ai/process-tree";

// The one way the Copilot integration runs git: argument arrays, an absolute git, long paths on,
// terminal prompts off (childEnv), a time limit and a tree kill. Output is cleaned of token-shaped
// text and only the tail is kept (specs/005-copilot-cli-spike/tasks.md T014).

const KEEP = 64 * 1024;

export type GitOptions = {
  cwd?: string;
  timeoutMs?: number;
  /** Called with each line of output (git writes clone progress with carriage returns). */
  onLine?: (line: string) => void;
  /** Extra environment variables, never a token. */
  env?: Record<string, string>;
  /** Keep stdout exactly as git wrote it (no trimming, no redaction), for NUL-separated status output and diffs. */
  raw?: boolean;
  /** How many characters of each stream are kept (the tail); the default suits messages, not diffs. */
  keep?: number;
  /** Text written to git's standard input (feature 009: a patch for `git apply`). Never a token. */
  input?: string;
};

export type GitResult = {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  /** git itself could not be started. */
  missing: boolean;
};

class Tail {
  private text = "";
  constructor(private readonly keep: number) {}
  push(chunk: string): void {
    this.text += chunk;
    if (this.text.length > this.keep * 2)
      this.text = this.text.slice(-this.keep);
  }
  value(raw = false): string {
    const tail = this.text.slice(-this.keep);
    return raw ? tail : redactText(tail.trim(), this.keep);
  }
}

export function gitAvailable(): boolean {
  const found = resolveExecutable("git");
  return found !== null && "path" in found;
}

export async function git(
  args: string[],
  options: GitOptions = {},
): Promise<GitResult> {
  for (const arg of args) {
    if (typeof arg !== "string" || arg.includes("\0"))
      throw new Error("git arguments must be strings without NUL");
  }
  const found = resolveExecutable("git");
  if (found === null || !("path" in found)) {
    return {
      ok: false,
      exitCode: null,
      stdout: "",
      stderr: "git is not installed or not on PATH",
      timedOut: false,
      missing: true,
    };
  }

  const stdout = new Tail(options.keep ?? KEEP);
  const stderr = new Tail(KEEP);
  const timeoutMs = options.timeoutMs ?? QUICK_MS;

  return new Promise<GitResult>((resolve) => {
    let child;
    try {
      child = spawnSafe(found.path, ["-c", "core.longpaths=true", ...args], {
        cwd: options.cwd,
        env: options.env,
      });
    } catch (error) {
      resolve({
        ok: false,
        exitCode: null,
        stdout: "",
        stderr: redactText(String(error)),
        timedOut: false,
        missing: false,
      });
      return;
    }

    let timedOut = false;
    let finished = false;
    const lineBuffers = { out: "", err: "" };
    const feed = (which: "out" | "err", chunk: string) => {
      (which === "out" ? stdout : stderr).push(chunk);
      if (!options.onLine) return;
      lineBuffers[which] += chunk;
      const parts = lineBuffers[which].split(/[\r\n]+/);
      lineBuffers[which] = parts.pop() ?? "";
      for (const part of parts)
        if (part !== "") options.onLine(redactText(part, 500));
    };

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => feed("out", chunk));
    child.stderr?.on("data", (chunk: string) => feed("err", chunk));
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(options.input);

    const timer = setTimeout(() => {
      timedOut = true;
      void killTree(child.pid);
    }, timeoutMs);

    const finish = (exitCode: number | null, spawnError?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (options.onLine) {
        for (const rest of [lineBuffers.out, lineBuffers.err])
          if (rest.trim() !== "") options.onLine(redactText(rest.trim(), 500));
      }
      resolve({
        ok: exitCode === 0 && !timedOut,
        exitCode,
        stdout: stdout.value(options.raw === true),
        stderr: spawnError ? redactText(spawnError) : stderr.value(),
        timedOut,
        missing: false,
      });
    };
    child.once("error", (error) => finish(null, error.message));
    child.once("close", (code) => finish(code));
  });
}
