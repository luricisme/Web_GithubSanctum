import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { getRuntimeConfig } from "@/lib/env";
import { redact } from "@/server/log";

export type CommandResult = {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

export type CommandOptions = { timeoutMs: number; cwd?: string };

/** What the connection checks and the sign-in start run commands through; tests replace it. */
export interface ToolRunner {
  run(
    file: string,
    args: string[],
    options: CommandOptions,
  ): Promise<CommandResult>;
}

// gh reads GITHUB_TOKEN in preference to its own sign-in, and loadEnvFile puts the app's token in
// process.env, so every child would inherit it. The app never passes a token to a CLI
// (constitution XIII), so these are removed from the child's environment.
// COPILOT_GITHUB_TOKEN is the one Copilot itself reads before its own sign-in, and the two
// COPILOT_PROVIDER_* variables carry a bring-your-own-key secret (feature 005, research R4).
const TOKEN_VARIABLES = new Set([
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
  "COPILOT_GITHUB_TOKEN",
  "COPILOT_PROVIDER_API_KEY",
  "COPILOT_PROVIDER_BEARER_TOKEN",
  // Feature 011: the read-only Jira and Zephyr values (constitution XIII 1.5.0), and the two aliases the
  // Jira credentials may be read from, are server-only like the GitHub token.
  "JIRA_BASE_URL",
  "JIRA_EMAIL",
  "JIRA_API_TOKEN",
  "EMAIL",
  "API_TOKEN",
  "ZEPHYR_ACCESS_KEY",
  "ZEPHYR_SECRET_KEY",
  "ZEPHYR_BASE_URL",
]);

const MAX_OUTPUT = 4096;

type Env = Record<string, string | undefined>;

export function childEnv(base: Env = process.env): Env {
  const env: Env = {};
  for (const [key, value] of Object.entries(base)) {
    if (!TOKEN_VARIABLES.has(key.toUpperCase())) env[key] = value;
  }
  env.GIT_TERMINAL_PROMPT = "0";
  env.GCM_INTERACTIVE = "never";
  return env;
}

const clean = (text: string) => redact(text.trim().slice(0, MAX_OUTPUT));

export const processRunner: ToolRunner = {
  run(file, args, options) {
    return new Promise((resolve) => {
      // An argument array and no shell: nothing is interpolated into a command line.
      execFile(
        file,
        args,
        {
          shell: false,
          windowsHide: true,
          maxBuffer: 1024 * 1024,
          timeout: options.timeoutMs,
          cwd: options.cwd,
          env: childEnv() as NodeJS.ProcessEnv,
          encoding: "utf8",
        },
        (error, stdout, stderr) => {
          if (!error) {
            resolve({
              ok: true,
              exitCode: 0,
              stdout: clean(stdout),
              stderr: clean(stderr),
              timedOut: false,
            });
            return;
          }
          const failure = error as NodeJS.ErrnoException & {
            killed?: boolean;
            code?: number | string;
          };
          resolve({
            ok: false,
            exitCode: typeof failure.code === "number" ? failure.code : null,
            stdout: clean(stdout ?? ""),
            stderr: clean(stderr ?? ""),
            timedOut: failure.killed === true,
          });
        },
      );
    });
  },
};

type CannedResult = { exitCode?: number; stdout?: string; stderr?: string };

/**
 * Canned results for the fixture stack: a JSON object whose keys are command lines
 * ("gh auth status") and values `{ exitCode, stdout, stderr }`. The longest key that starts the
 * command line wins; a command with no entry behaves like a program that is not installed.
 * A sibling `<name>.override.json`, when present, replaces the table, so a test can make tools
 * missing or failing without touching the tracked file.
 */
export function fixtureRunner(path: string): ToolRunner {
  const overridePath = path.replace(/\.json$/, ".override.json");
  return {
    async run(file, args) {
      let table: Record<string, CannedResult> = {};
      try {
        const source = existsSync(overridePath) ? overridePath : path;
        table = JSON.parse(readFileSync(source, "utf8")) as typeof table;
      } catch {
        // an unreadable file means nothing is installed
      }
      const line = [file, ...args].join(" ");
      const key = Object.keys(table)
        .filter((candidate) => line.startsWith(candidate))
        .sort((a, b) => b.length - a.length)[0];
      if (key === undefined) {
        return {
          ok: false,
          exitCode: null,
          stdout: "",
          stderr: "not found",
          timedOut: false,
        };
      }
      const canned = table[key];
      const exitCode = canned.exitCode ?? 0;
      return {
        ok: exitCode === 0,
        exitCode,
        stdout: canned.stdout ?? "",
        stderr: canned.stderr ?? "",
        timedOut: false,
      };
    },
  };
}

export function getToolRunner(): ToolRunner {
  const { fixtureToolsPath } = getRuntimeConfig();
  return fixtureToolsPath ? fixtureRunner(fixtureToolsPath) : processRunner;
}

export function runCommand(
  file: string,
  args: string[],
  options: CommandOptions,
  runner: ToolRunner = getToolRunner(),
): Promise<CommandResult> {
  return runner.run(file, args, options);
}
