import { err, fail, ok, type Result } from "@/lib/ai/failures";
import { isTooOld } from "@/lib/ai/classify";
import {
  parseCopilotLogin,
  parseCopilotVersion,
} from "@/lib/connections/tools";
import { QUICK_MS } from "@/lib/ai/limits";
import {
  resolveExecutable,
  spawnSafe,
  killTree,
} from "@/server/ai/process-tree";
import { readConfig } from "@/server/connections/copilot";

// Which Copilot CLI the app would start, its version, and whether its config shows a sign-in
// (specs/005-copilot-cli-spike/research.md R0, spec FR-028). It never starts an AI session, and it
// leaves feature 003's own check unchanged. `copilotCommand` is a parameter for tests only: no
// environment variable, setting or route supplies it.

export type CopilotCommand = { file: string; args: string[] };

export type CopilotCheck = { version: string; signedIn: boolean; path: string };

export type CheckOptions = {
  copilotCommand?: CopilotCommand;
  /** For tests: the text of Copilot's config; `undefined` reads the real file. */
  configText?: string | null;
};

/** The program and its fixed leading arguments, or the reason it cannot be started. */
export function commandFor(
  options: CheckOptions,
): Result<{ file: string; prefix: string[] }> {
  if (options.copilotCommand)
    return ok({
      file: options.copilotCommand.file,
      prefix: options.copilotCommand.args,
    });
  const resolved = resolveExecutable("copilot");
  if (resolved === null)
    return err(fail("copilot_not_installed", "no copilot.exe on PATH"));
  if ("wrapperOnly" in resolved)
    return err(
      fail(
        "copilot_not_installed",
        `only a script wrapper was found (${resolved.wrapperOnly}); the app cannot start it without a shell`,
      ),
    );
  return ok({ file: resolved.path, prefix: [] });
}

function versionOf(file: string, prefix: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnSafe(file, [...prefix, "--version"]);
    } catch {
      resolve(null);
      return;
    }
    let out = "";
    child.stdout?.on("data", (chunk) => (out += chunk));
    child.stdin?.end();
    const timer = setTimeout(() => void killTree(child.pid), QUICK_MS);
    child.once("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.once("close", () => {
      clearTimeout(timer);
      resolve(parseCopilotVersion(out));
    });
  });
}

export async function checkCopilot(
  options: CheckOptions = {},
): Promise<Result<CopilotCheck>> {
  const command = commandFor(options);
  if (!command.ok) return command;
  const version = await versionOf(command.value.file, command.value.prefix);
  if (version === null)
    return err(
      fail("copilot_not_installed", "copilot --version did not answer"),
    );
  if (isTooOld(version))
    return err(fail("copilot_too_old", `version ${version}`));
  const config =
    options.configText !== undefined ? options.configText : await readConfig();
  const signedIn = config ? parseCopilotLogin(config) !== null : false;
  return ok({ version, signedIn, path: command.value.file });
}
