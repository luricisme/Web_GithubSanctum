import { getRuntimeConfig } from "@/lib/env";
import { parseCopilotLogin } from "@/lib/connections/tools";
import type { CopilotStatus } from "@/lib/connections/tool-status";
import { checkCopilot as resolvedCheck } from "@/server/ai/copilot-check";
import {
  checkCopilot as cannedCheck,
  readConfig,
} from "@/server/copilot-config";

// The Copilot row of Setup, Connections, on the same resolved executable and version that AI runs
// and the model list use (follow-up 7 of the 005 decision record). In the fixture stack it keeps
// feature 003's canned check, so no test starts the real Copilot.
export async function copilotStatus(): Promise<CopilotStatus> {
  if (getRuntimeConfig().fixtureToolsPath) return cannedCheck();
  const checked = await resolvedCheck();
  if (checked.ok) {
    const config = await readConfig();
    return {
      kind: "installed",
      version: checked.value.version,
      login: config ? parseCopilotLogin(config) : null,
      path: checked.value.path,
    };
  }
  if (checked.failure.reason === "copilot_too_old") {
    const version = /version (\S+)/.exec(checked.failure.detail ?? "")?.[1];
    return { kind: "too_old", version: version ?? null };
  }
  return { kind: "not_installed" };
}
