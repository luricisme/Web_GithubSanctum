import { join } from "node:path/win32";
import { exePath } from "@/lib/desktop/bridge";
import { getRuntimeConfig } from "@/lib/env";
import { runCommand, type ToolRunner } from "@/server/exec";
import { logSafe } from "@/server/log";

// Start at Windows sign-in (contracts/background-service.md, "Sign-in start"; for the desktop app
// specs/014-desktop-app/contracts/desktop-shell.md, "Start at sign-in"). The only thing
// written outside the database is one value under HKCU\...\Run, and only from the Schedule
// switches, `npm run service:install`, or once as the stored default on the very first run.

export const RUN_KEY =
  "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
export const VALUE_NAME = "GithubSanctum";
const TIMEOUT_MS = 10_000;

export type AutostartStatus = { enabled: boolean; openBrowser: boolean };

export type AutostartResult =
  { ok: true; status: AutostartStatus } | { ok: false; message: string };

export type AutostartDeps = {
  runner?: ToolRunner;
  /** The project folder; the script path is built from it. */
  cwd?: string;
  /** Whether this environment can register at all (Windows, background service on). */
  supported?: boolean;
};

export function autostartSupported(): boolean {
  return process.platform === "win32" && !getRuntimeConfig().backgroundOff;
}

// A quote or control character in the folder could end the quoted path in the registry value
// early, so such a folder is refused instead of escaped.
function assertSafeFolder(folder: string): void {
  if (/["\u0000-\u001f\u007f]/.test(folder)) {
    throw new RangeError(
      "The project folder has a character that cannot be registered.",
    );
  }
}

/**
 * The command stored in the Run key; the open-browser choice is carried by its last flag. The desktop
 * app starts itself, and there the same choice opens its window.
 */
export function startCommand(folder: string, openBrowser: boolean): string {
  const exe = exePath();
  assertSafeFolder(exe ?? folder);
  if (exe) return `"${exe}"${openBrowser ? "" : " --background"}`;
  const script = join(folder, "scripts", "windows", "start-background.ps1");
  return (
    `powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${script}"` +
    (openBrowser ? " -OpenBrowser" : "")
  );
}

function resolve(deps: AutostartDeps) {
  return {
    runner: deps.runner,
    cwd: deps.cwd ?? process.cwd(),
    supported: deps.supported ?? autostartSupported(),
  };
}

/** The data of the registry value from `reg query` output, or null when it is not there. */
export function parseQuery(stdout: string): string | null {
  for (const line of stdout.split(/\r?\n/)) {
    const match = /^\s*GithubSanctum\s+REG_SZ\s+(.*?)\s*$/.exec(line);
    if (match) return match[1];
  }
  return null;
}

/** Reads the registry; `enabled` only when the value is exactly one of the two commands we write. */
export async function getAutostart(
  deps: AutostartDeps = {},
): Promise<AutostartStatus | "unsupported"> {
  const { runner, cwd, supported } = resolve(deps);
  if (!supported) return "unsupported";
  const result = await runCommand(
    "reg",
    ["query", RUN_KEY, "/v", VALUE_NAME],
    { timeoutMs: TIMEOUT_MS },
    runner,
  );
  const data = result.ok ? parseQuery(result.stdout) : null;
  if (data === null) return { enabled: false, openBrowser: false };
  if (data === startCommand(cwd, true))
    return { enabled: true, openBrowser: true };
  if (data === startCommand(cwd, false)) {
    return { enabled: true, openBrowser: false };
  }
  // Something else is registered under our name: not ours, so not claimed as on.
  return { enabled: false, openBrowser: false };
}

/**
 * The stored default on the very first run: sign-in start on, without the browser (spec US4). A
 * failure is logged and the Schedule page then shows the difference between the switch and
 * Windows.
 */
export async function applyDefaultAutostart(
  deps: AutostartDeps = {},
): Promise<void> {
  if (!(deps.supported ?? autostartSupported())) return;
  const result = await setAutostart(true, false, deps);
  if (!result.ok) logSafe("default start at sign-in was not registered");
}

/**
 * Registers or removes the sign-in start, then reads the registry back. Success is claimed only
 * when the readback shows what was asked for (contracts/setup-page.md).
 */
export async function setAutostart(
  enabled: boolean,
  openBrowser: boolean,
  deps: AutostartDeps = {},
): Promise<AutostartResult> {
  const { runner, cwd, supported } = resolve(deps);
  if (!supported) {
    return {
      ok: false,
      message: "Start at sign-in is not available in this environment.",
    };
  }
  const wantBrowser = enabled && openBrowser;
  let command: string | null = null;
  if (enabled) {
    try {
      command = startCommand(cwd, wantBrowser);
    } catch {
      return {
        ok: false,
        message:
          "The project folder name has a character that cannot be registered.",
      };
    }
  }
  const args = enabled
    ? ["add", RUN_KEY, "/v", VALUE_NAME, "/t", "REG_SZ", "/d", command!, "/f"]
    : ["delete", RUN_KEY, "/v", VALUE_NAME, "/f"];
  // Deleting a value that is not there fails; the readback below decides what is true.
  await runCommand("reg", args, { timeoutMs: TIMEOUT_MS }, runner);

  const status = await getAutostart(deps);
  if (status === "unsupported") {
    return {
      ok: false,
      message: "Start at sign-in is not available in this environment.",
    };
  }
  const matches =
    status.enabled === enabled &&
    (!enabled || status.openBrowser === wantBrowser);
  return matches
    ? { ok: true, status }
    : {
        ok: false,
        message:
          "Windows did not keep that change. Start at sign-in is " +
          (status.enabled ? "on" : "off") +
          ".",
      };
}
