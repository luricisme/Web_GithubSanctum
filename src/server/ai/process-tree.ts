import { spawn, type ChildProcess } from "node:child_process";
import { accessSync, constants, existsSync, statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { childEnv } from "@/server/exec";

// Starting and stopping processes for the Copilot integration (specs/005-copilot-cli-spike/
// research.md R0 and R5). Nothing here uses a shell, and nothing is started by a bare name the
// operating system would look up on its own: callers pass an absolute path.

export type Resolved = { path: string } | { wrapperOnly: string } | null;

const WINDOWS_EXECUTABLE = [".exe", ".com"];
const WINDOWS_WRAPPERS = ["", ".cmd", ".bat", ".ps1"];

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function isExecutable(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Where `name` would run from without a shell. On Windows only `.exe` and `.com` files run, so a
 * `copilot.cmd` or `copilot.ps1` alone is reported as `wrapperOnly`, never started. `pathEnv` and
 * `platform` exist so a test can use a temporary PATH.
 */
export function findExecutable(
  name: string,
  pathEnv: string = process.env.PATH ?? process.env.Path ?? "",
  platform: NodeJS.Platform = process.platform,
): Resolved {
  const windows = platform === "win32";
  const separator = windows ? ";" : delimiter;
  const directories = pathEnv
    .split(separator)
    .map((entry) => entry.trim().replace(/^"|"$/g, ""))
    .filter((entry) => entry !== "" && isAbsolute(entry));

  if (!windows) {
    for (const directory of directories) {
      const candidate = join(directory, name);
      if (isExecutable(candidate)) return { path: candidate };
    }
    return null;
  }

  const hasExtension = /\.[A-Za-z0-9]+$/.test(name);
  const base = hasExtension ? name.replace(/\.[A-Za-z0-9]+$/, "") : name;
  const runnable = hasExtension
    ? WINDOWS_EXECUTABLE.includes(
        name.slice(name.lastIndexOf(".")).toLowerCase(),
      )
      ? [""]
      : []
    : WINDOWS_EXECUTABLE;
  for (const directory of directories) {
    for (const extension of runnable) {
      const candidate = join(
        directory,
        `${hasExtension ? name : base}${extension}`,
      );
      if (isFile(candidate)) return { path: candidate };
    }
  }
  for (const directory of directories) {
    for (const extension of WINDOWS_WRAPPERS) {
      const candidate = join(directory, `${base}${extension}`);
      if (isFile(candidate)) return { wrapperOnly: candidate };
    }
  }
  return null;
}

const cache = new Map<string, Resolved>();

/** `findExecutable` on the process PATH, cached for the life of the process. */
export function resolveExecutable(name: string): Resolved {
  const cached = cache.get(name);
  if (cached !== undefined) return cached;
  const found = findExecutable(name);
  if (found !== null) cache.set(name, found);
  return found;
}

export function clearResolveCache(): void {
  cache.clear();
}

export type SpawnOptions = {
  cwd?: string;
  /** Added to the cleaned environment (never a token). */
  env?: Record<string, string>;
};

/** Start a program from an absolute path with an argument array: no shell, no window. */
export function spawnSafe(
  file: string,
  args: string[],
  options: SpawnOptions = {},
): ChildProcess {
  if (!isAbsolute(file))
    throw new Error(`spawnSafe needs an absolute path, got "${file}"`);
  for (const arg of args) {
    if (typeof arg !== "string" || arg.includes("\0"))
      throw new Error("spawnSafe arguments must be strings without NUL");
  }
  return spawn(file, args, {
    shell: false,
    windowsHide: true,
    cwd: options.cwd,
    env: { ...childEnv(), ...options.env } as NodeJS.ProcessEnv,
    stdio: ["pipe", "pipe", "pipe"],
    // A process group on POSIX so the whole tree can be killed; Windows uses taskkill /T.
    detached: process.platform !== "win32",
  });
}

function taskkillPath(): string {
  const root = process.env.SystemRoot ?? process.env.windir ?? "C:\\Windows";
  return join(root, "System32", "taskkill.exe");
}

/** Stop a process and everything it started. Idempotent; a process that is gone is not an error. */
export async function killTree(pid: number | undefined): Promise<void> {
  if (pid === undefined || !Number.isInteger(pid) || pid <= 0) return;
  if (process.platform === "win32") {
    const executable = taskkillPath();
    if (!existsSync(executable)) return;
    await new Promise<void>((resolve) => {
      const child = spawn(executable, ["/PID", String(pid), "/T", "/F"], {
        shell: false,
        windowsHide: true,
        stdio: "ignore",
      });
      child.once("error", () => resolve());
      child.once("exit", () => resolve());
    });
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
}

/** True while a process with this id exists (used to prove a tree was killed). */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
