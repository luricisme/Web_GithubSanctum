import { answerBusy, isDesktop } from "@/lib/desktop/bridge";
import {
  autostartSupported,
  getAutostart,
  setAutostart,
  type AutostartDeps,
} from "@/server/autostart";
import { logSafe } from "@/server/log";
import { busySentences } from "@/server/runs/active-runs";
import { getSettings } from "@/server/settings/store";

// What the server does for the desktop shell (feature 014); nothing outside the desktop app.

/**
 * Gives Windows the stored sign-in choice, which is on by default, when Windows does not have it. The
 * "very first run" of the web version (scheduler.ts) is not enough here: after a new installation over
 * kept data the settings are there already, while Windows knows nothing of the app.
 * Turning it off in Setup is stored, so that stays off.
 */
export async function registerSignIn(deps: AutostartDeps = {}): Promise<void> {
  const { settings } = await getSettings();
  if (!settings.autostart) return;
  const status = await getAutostart(deps);
  if (status === "unsupported" || status.enabled) return;
  const result = await setAutostart(true, settings.openBrowser, deps);
  if (!result.ok) logSafe("start at sign-in was not registered");
}

export function connectDesktop(): void {
  if (!isDesktop()) return;
  answerBusy(busySentences);
  if (autostartSupported())
    registerSignIn().catch((error) =>
      logSafe("start at sign-in was not registered", error),
    );
}
