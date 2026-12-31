import { isDesktop, send } from "@/lib/desktop/bridge";
import { getRuntimeConfig } from "@/lib/env";
import { runCommand, type ToolRunner } from "@/server/exec";
import type { NewCounts } from "@/server/inbox/diff";

// The Windows toast (contracts/background-service.md, "Notification"). The text is built only from
// integers and fixed words: no title, branch, author or comment text ever reaches the toast
// (spec FR-020, constitution XIII).

export type ToastResult = "shown" | "failed";

export interface Notifier {
  show(title: string, lines: string[], openUrl: string): Promise<ToastResult>;
}

export const TOAST_TITLE = "GithubSanctum";
export const TEST_TOAST_LINE = "Test notification";

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** One line per non-zero count, in a fixed order. */
export function toastLines(counts: NewCounts): string[] {
  const lines: string[] = [];
  if (counts.reviewRequests > 0) {
    lines.push(
      plural(counts.reviewRequests, "review request", "review requests"),
    );
  }
  if (counts.newComments > 0) {
    lines.push(
      `${plural(counts.newComments, "new comment", "new comments")} on your PRs`,
    );
  }
  if (counts.newReviews > 0) {
    lines.push(
      `${plural(counts.newReviews, "new review", "new reviews")} on your PRs`,
    );
  }
  return lines;
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// The AppUserModelID of Windows PowerShell, which every Windows 10 and 11 installation has, so the
// toast shows without registering an app of our own.
const APP_ID =
  "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe";

/** The fixed script; the only variable data is the escaped title, lines and URL in the XML. */
export function toastScript(
  title: string,
  lines: string[],
  openUrl: string,
): string {
  const texts = [title, ...lines]
    .map((text) => `<text>${escapeXml(text)}</text>`)
    .join("");
  // XML escaping removes every single quote, so the PowerShell string cannot be left early.
  const xml =
    `<toast activationType="protocol" launch="${escapeXml(openUrl)}">` +
    `<visual><binding template="ToastGeneric">${texts}</binding></visual></toast>`;
  return [
    "$ErrorActionPreference = 'Stop'",
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
    "[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null",
    "$xml = New-Object Windows.Data.Xml.Dom.XmlDocument",
    `$xml.LoadXml('${xml}')`,
    "$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)",
    `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${APP_ID}').Show($toast)`,
  ].join("\n");
}

/** UTF-16LE base64, the form `powershell -EncodedCommand` expects. */
export function encodeCommand(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

const TOAST_TIMEOUT_MS = 10_000;

export function powershellNotifier(runner?: ToolRunner): Notifier {
  return {
    async show(title, lines, openUrl) {
      const result = await runCommand(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-EncodedCommand",
          encodeCommand(toastScript(title, lines, openUrl)),
        ],
        { timeoutMs: TOAST_TIMEOUT_MS },
        runner,
      );
      return result.ok ? "shown" : "failed";
    },
  };
}

/** The desktop shell shows it under the app's own name; a click opens the inbox in the app's window. */
export const desktopNotifier: Notifier = {
  show: (title, lines) =>
    send({ type: "notify", title, lines }).catch(() => "failed"),
};

export const noopNotifier: Notifier = {
  async show() {
    return "failed";
  },
};

export function notificationsSupported(): boolean {
  return process.platform === "win32" && !getRuntimeConfig().backgroundOff;
}

export function getNotifier(): Notifier {
  if (!notificationsSupported()) return noopNotifier;
  return isDesktop() ? desktopNotifier : powershellNotifier();
}

/** Shows the toast for a set of counts, with the link to the inbox. */
export function notifyCounts(
  counts: NewCounts,
  notifier: Notifier = getNotifier(),
): Promise<ToastResult> {
  return notifier.show(
    TOAST_TITLE,
    toastLines(counts),
    `${getRuntimeConfig().sanctumUrl}/`,
  );
}

/** The test toast on the Schedule page. */
export function sendTestToast(
  notifier: Notifier = getNotifier(),
): Promise<ToastResult> {
  return notifier.show(
    TOAST_TITLE,
    [TEST_TOAST_LINE],
    `${getRuntimeConfig().sanctumUrl}/`,
  );
}
