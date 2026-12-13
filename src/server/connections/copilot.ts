import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { getRuntimeConfig } from "@/lib/env";
import {
  parseCopilotLogin,
  parseCopilotVersion,
} from "@/lib/connections/tools";
import type { CopilotStatus } from "@/lib/connections/tool-status";
import { runCommand, type ToolRunner } from "@/server/exec";

const QUICK_MS = 10_000;
const MAX_CONFIG_BYTES = 256 * 1024;

/**
 * The text of Copilot's own config file. In the fixture stack it comes from the canned tool table
 * (the command name `copilot-config`), so a test never reads the real file of the machine it runs
 * on. Anything unreadable is simply absent.
 */
export async function readConfig(runner?: ToolRunner): Promise<string | null> {
  if (getRuntimeConfig().fixtureToolsPath) {
    const canned = await runCommand(
      "copilot-config",
      [],
      { timeoutMs: QUICK_MS },
      runner,
    );
    return canned.ok ? canned.stdout : null;
  }
  try {
    const text = await readFile(
      join(homedir(), ".copilot", "config.json"),
      "utf8",
    );
    return text.length > MAX_CONFIG_BYTES ? null : text;
  } catch {
    return null;
  }
}

/**
 * Installed (and which version), and whom it is signed in as when its config says so. The keyring
 * token is never read, and nothing is run that would start an AI session.
 */
export async function checkCopilot(
  runner?: ToolRunner,
): Promise<CopilotStatus> {
  const result = await runCommand(
    "copilot",
    ["--version"],
    { timeoutMs: QUICK_MS },
    runner,
  );
  const version = result.ok ? parseCopilotVersion(result.stdout) : null;
  if (!version) return { kind: "not_installed" };
  const config = await readConfig(runner);
  return {
    kind: "installed",
    version,
    login: config ? parseCopilotLogin(config) : null,
  };
}
