import { formatLocalDate } from "@/lib/inbox/format";
import { sentenceFor, type ErrorCode } from "@/lib/inbox/messages";
import { nextInstant } from "@/lib/settings/schedule";
import { isDesktop } from "@/lib/desktop/bridge";
import { getRuntimeConfig } from "@/lib/env";
import { now as clockNow } from "@/server/clock";
import { getAutostart } from "@/server/autostart";
import { hasGithubToken } from "@/server/github";
import { readLatestRuns } from "@/server/db/inbox-store";
import type {
  NotificationsAvailability,
  SchedulePage,
} from "@/lib/settings/schedule-page";
import { getSettings } from "./store";

export type { NotificationsAvailability, SchedulePage };

const TRIGGER_LABEL: Record<string, string> = {
  scheduled: "scheduled",
  catch_up: "catch-up after a missed time",
  manual: "Refresh button",
};

const NOTIFICATION_LABEL: Record<string, string> = {
  sent: "Notification sent",
  failed: "Notification could not be shown",
  skipped_baseline: "No notification: first fetch, nothing to compare",
  skipped_off: "No notification: notifications are off",
  skipped_none: "No notification: nothing new",
};

export function notificationsAvailability(): NotificationsAvailability {
  if (getRuntimeConfig().backgroundOff) {
    return { available: false, reason: "Disabled in this environment" };
  }
  if (process.platform !== "win32") {
    return { available: false, reason: "Windows only" };
  }
  return { available: true };
}

/** The sign-in switches: Windows is the fact where it can be read, the stored setting elsewhere. */
async function signInState(stored: {
  autostart: boolean;
  openBrowser: boolean;
}): Promise<SchedulePage["signIn"]> {
  const desktop = isDesktop();
  const availability = notificationsAvailability();
  if (!availability.available) {
    return {
      desktop,
      disabledReason: availability.reason,
      autostart: stored.autostart,
      openBrowser: stored.openBrowser,
      note: null,
    };
  }
  const status = await getAutostart();
  if (status === "unsupported") {
    return {
      desktop,
      disabledReason: "Disabled in this environment",
      autostart: stored.autostart,
      openBrowser: stored.openBrowser,
      note: null,
    };
  }
  const differs =
    status.enabled !== stored.autostart ||
    (status.enabled && status.openBrowser !== stored.openBrowser);
  return {
    desktop,
    disabledReason: null,
    autostart: status.enabled,
    openBrowser: status.openBrowser,
    note: differs
      ? "Windows and the saved setting disagree. The switches show what Windows has. Change a switch to bring them back together."
      : null,
  };
}

/** Everything the Schedule section shows (contracts/setup-page.md). */
export async function loadSchedulePage(): Promise<SchedulePage> {
  const at = clockNow();
  const [{ settings }, runs] = await Promise.all([
    getSettings(),
    readLatestRuns(5),
  ]);
  const finished = runs.find(
    (run) => run.status !== "running" && run.finishedAt,
  );
  const config = getRuntimeConfig();

  return {
    fetchTime: settings.fetchTime,
    nextFetchLabel: hasGithubToken()
      ? formatLocalDate(nextInstant(at, settings.fetchTime))
      : null,
    notifications: settings.notifications,
    notificationsAvailability: notificationsAvailability(),
    signIn: await signInState(settings),
    lastFetch:
      finished && finished.finishedAt
        ? {
            outcome:
              finished.status === "success"
                ? "Succeeded"
                : finished.status === "partial"
                  ? "Partly succeeded"
                  : "Failed",
            whenLabel: formatLocalDate(finished.finishedAt),
            triggerLabel: TRIGGER_LABEL[finished.trigger] ?? finished.trigger,
            sentence:
              finished.status === "success" || !finished.errorCode
                ? null
                : sentenceFor(finished.errorCode as ErrorCode, {
                    retryAtLabel: finished.retryAt
                      ? formatLocalDate(finished.retryAt)
                      : undefined,
                  }),
            notificationLabel:
              NOTIFICATION_LABEL[finished.notification] ?? null,
          }
        : null,
    service: {
      disabledReason: config.backgroundOff
        ? "Disabled in this environment"
        : null,
      runningSince: config.backgroundOff
        ? null
        : formatLocalDate(new Date(at.getTime() - process.uptime() * 1000)),
    },
  };
}
