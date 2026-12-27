"use server";

import { languageSchema, verdictSchema } from "@/lib/settings/defaults";
import { setRepoLanguage } from "@/server/settings/languages";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { setLinkedIssuesInput } from "@/lib/issues/actions";
import { planOwnerToggle, planRepoToggle } from "@/lib/settings/repositories";
import {
  ownerSchema,
  parseRuleTarget,
  repoNameSchema,
  scopeModeSchema,
} from "@/lib/settings/schema";
import { fetchTimeSchema, reposFolderSchema } from "@/lib/settings/schema";
import { folderLines, folderUsable } from "@/lib/connections/folder-lines";
import { visibleRows } from "@/lib/settings/scope";
import { checkFolder } from "@/server/connections/repos-folder";
import { setAutostart as registerAutostart } from "@/server/background/autostart";
import {
  notificationsSupported,
  sendTestToast,
} from "@/server/background/notifier";
import { readKnownRepositories, readRows } from "@/server/inbox/store";
import { jiraBaseUrl } from "@/server/issues/ready";
import { logSafe } from "@/server/log";
import { setLinkedIssueRepo } from "@/server/settings/linked-issues";
import { setQuickCheck as saveQuickCheck } from "@/server/settings/quick-check";
import {
  applyRuleChange,
  getSettings,
  listRules,
  setRule,
  updateSettings,
} from "@/server/settings/store";

// Server actions of the Setup page (contracts/setup-page.md). Every action parses its input with
// Zod, answers `{ ok: true }` or `{ ok: false, message }` in plain words, and never returns or logs
// an exception object. Next's built-in Origin/Host check guards every call.

export type ActionResult =
  { ok: true; message?: string } | { ok: false; message: string };

const FAILED: ActionResult = {
  ok: false,
  message:
    "That could not be saved. Check that the local database is running, then try again.",
};
const INVALID: ActionResult = {
  ok: false,
  message: "That value is not valid.",
};

function refresh(...paths: string[]) {
  for (const path of ["/", ...paths]) revalidatePath(path);
}

async function guarded(
  name: string,
  work: () => Promise<ActionResult>,
): Promise<ActionResult> {
  try {
    return await work();
  } catch (error) {
    logSafe(`setup action ${name} failed`, error);
    return FAILED;
  }
}

export type FolderResult = {
  ok: boolean;
  message?: string;
  lines: string[];
};

/** The inbox repositories the folder is compared with, as `owner/name`. */
async function inboxRepositoryNames(): Promise<string[]> {
  const [{ settings }, rules, rows] = await Promise.all([
    getSettings(),
    listRules(),
    readRows(),
  ]);
  const typed = rows.map((pr) => ({
    ...pr,
    list: pr.list as "mine" | "review",
    reviewReason: pr.reviewReason as "requested" | "reviewed_changed" | null,
  }));
  return [
    ...new Set(
      visibleRows(typed, settings, rules).map((pr) => `${pr.owner}/${pr.repo}`),
    ),
  ].sort();
}

async function folderResult(
  path: string,
  save: boolean,
): Promise<FolderResult> {
  const parsed = reposFolderSchema.safeParse(path);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "That path is not valid.",
      lines: [],
    };
  }
  return guardedFolder(async () => {
    const check = await checkFolder(parsed.data, await inboxRepositoryNames());
    const lines = folderLines(check);
    if (!save) return { ok: true, lines };
    if (!folderUsable(check)) {
      return {
        ok: false,
        message: "Not saved. The folder must exist and be writable.",
        lines,
      };
    }
    await updateSettings({ reposFolder: parsed.data });
    refresh("/setup/repositories");
    return { ok: true, message: "Saved.", lines };
  });
}

async function guardedFolder(
  work: () => Promise<FolderResult>,
): Promise<FolderResult> {
  try {
    return await work();
  } catch (error) {
    logSafe("setup action folder check failed", error);
    return { ok: false, message: FAILED.message, lines: [] };
  }
}

export async function checkReposFolder(input: unknown): Promise<FolderResult> {
  const parsed = z.object({ path: z.string().max(1000) }).safeParse(input);
  if (!parsed.success)
    return { ok: false, message: INVALID.message, lines: [] };
  return folderResult(parsed.data.path, false);
}

export async function saveReposFolder(input: unknown): Promise<FolderResult> {
  const parsed = z.object({ path: z.string().max(1000) }).safeParse(input);
  if (!parsed.success)
    return { ok: false, message: INVALID.message, lines: [] };
  return folderResult(parsed.data.path, true);
}

/** Only revalidates the page; nothing stored changes. */
export async function recheckConnections(): Promise<ActionResult> {
  revalidatePath("/setup/connections");
  return { ok: true };
}

export async function saveSchedule(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ fetchTime: fetchTimeSchema }).safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Use the 24-hour format HH:MM, for example 06:00.",
    };
  }
  return guarded("saveSchedule", async () => {
    await updateSettings({ fetchTime: parsed.data.fetchTime });
    refresh("/setup/schedule");
    return { ok: true };
  });
}

export async function setNotifications(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ enabled: z.boolean() }).safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("setNotifications", async () => {
    await updateSettings({ notifications: parsed.data.enabled });
    refresh("/setup/schedule");
    return { ok: true };
  });
}

export async function setAutostart(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ enabled: z.boolean() }).safeParse(input);
  if (!parsed.success) return INVALID;
  const { enabled } = parsed.data;
  return guarded("setAutostart", async () => {
    const { settings } = await getSettings();
    const result = await registerAutostart(
      enabled,
      enabled && settings.openBrowser,
    );
    // Success is claimed only when Windows shows the change (the readback inside registerAutostart).
    if (!result.ok) return { ok: false, message: result.message };
    await updateSettings({ autostart: enabled });
    refresh("/setup/schedule");
    return { ok: true };
  });
}

export async function setOpenBrowser(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ enabled: z.boolean() }).safeParse(input);
  if (!parsed.success) return INVALID;
  const { enabled } = parsed.data;
  return guarded("setOpenBrowser", async () => {
    const { settings } = await getSettings();
    if (!settings.autostart) {
      return { ok: false, message: "Turn on start at sign-in first." };
    }
    const result = await registerAutostart(true, enabled);
    if (!result.ok) return { ok: false, message: result.message };
    await updateSettings({ openBrowser: enabled });
    refresh("/setup/schedule");
    return { ok: true };
  });
}

export async function sendTestNotification(): Promise<ActionResult> {
  if (!notificationsSupported()) {
    return {
      ok: false,
      message: "Notifications are not available in this environment.",
    };
  }
  return guarded("sendTestNotification", async () => {
    const result = await sendTestToast();
    return result === "shown"
      ? {
          ok: true,
          message:
            "Test notification sent. If you do not see it, check that Windows notifications and Focus assist allow it.",
        }
      : {
          ok: false,
          message:
            "The notification could not be shown. Check that Windows notifications are on.",
        };
  });
}

export async function setScope(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ mode: scopeModeSchema }).safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("setScope", async () => {
    await updateSettings({ repoScope: parsed.data.mode });
    refresh("/setup/repositories");
    return { ok: true };
  });
}

export async function setKeepReviewed(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ enabled: z.boolean() }).safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("setKeepReviewed", async () => {
    await updateSettings({ keepReviewed: parsed.data.enabled });
    refresh("/setup/repositories");
    return { ok: true };
  });
}

const repoToggle = z.object({
  owner: ownerSchema,
  name: repoNameSchema,
  shown: z.boolean(),
});

export async function setRepoShown(input: unknown): Promise<ActionResult> {
  const parsed = repoToggle.safeParse(input);
  if (!parsed.success) return INVALID;
  const { owner, name, shown } = parsed.data;
  return guarded("setRepoShown", async () => {
    const [{ settings }, rules, known] = await Promise.all([
      getSettings(),
      listRules(),
      readKnownRepositories(),
    ]);
    const siblings = known
      .filter((repo) => repo.owner.toLowerCase() === owner)
      .map((repo) => repo.name);
    await applyRuleChange(
      planRepoToggle(settings.repoScope, rules, owner, name, shown, siblings),
    );
    refresh("/setup/repositories");
    return { ok: true };
  });
}

export async function setOwnerShown(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({ owner: ownerSchema, shown: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("setOwnerShown", async () => {
    const [{ settings }, rules] = await Promise.all([
      getSettings(),
      listRules(),
    ]);
    await applyRuleChange(
      planOwnerToggle(
        settings.repoScope,
        rules,
        parsed.data.owner,
        parsed.data.shown,
      ),
    );
    refresh("/setup/repositories");
    return { ok: true };
  });
}

/** For something the list does not show: hides it (all except hidden) or selects it (only selected). */
export async function removeRule(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({
      kind: z.enum(["hidden", "selected"]),
      owner: ownerSchema,
      name: z.union([z.literal(""), repoNameSchema]),
    })
    .safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("removeRule", async () => {
    await setRule(parsed.data.kind, parsed.data.owner, parsed.data.name, false);
    refresh("/setup/repositories");
    return { ok: true };
  });
}

/** For something the list does not show: hides it (all except hidden) or selects it (only selected). */
export async function addRuleByName(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ value: z.string().max(200) }).safeParse(input);
  const target = parsed.success ? parseRuleTarget(parsed.data.value) : null;
  if (!target) {
    return {
      ok: false,
      message: "Enter an owner (acme) or a repository (acme/web).",
    };
  }
  return guarded("addRuleByName", async () => {
    const { settings } = await getSettings();
    const kind = settings.repoScope === "only_selected" ? "selected" : "hidden";
    await setRule(kind, target.owner, target.name, true);
    refresh("/setup/repositories");
    return {
      ok: true,
      message:
        kind === "selected"
          ? `${target.name ? `${target.owner}/${target.name}` : target.owner} is now selected.`
          : `${target.name ? `${target.owner}/${target.name}` : target.owner} is now hidden.`,
    };
  });
}

/** Feature 011: turn "Fetch linked Jira issues" on or off for one repository. */
export async function setLinkedIssues(input: unknown): Promise<ActionResult> {
  const parsed = setLinkedIssuesInput.safeParse(input);
  if (!parsed.success) return INVALID;
  const { owner, name, on } = parsed.data;
  if (on && jiraBaseUrl() === null)
    return {
      ok: false,
      message: "Connect Jira in Setup, Connections before turning this on.",
    };
  return guarded("setLinkedIssues", async () => {
    await setLinkedIssueRepo(owner, name, on);
    refresh("/setup/repositories");
    return { ok: true };
  });
}

/** Feature 009: pre-tick "also resolve thread" in the reply step of Resolve with AI. */
export async function setAlsoResolveDefault(
  input: unknown,
): Promise<ActionResult> {
  const parsed = z.object({ enabled: z.boolean() }).strict().safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("setAlsoResolveDefault", async () => {
    await updateSettings({ alsoResolveDefault: parsed.data.enabled });
    refresh("/setup/repositories");
    return { ok: true };
  });
}

const quickCheckInput = z
  .object({
    owner: ownerSchema,
    name: repoNameSchema,
    command: z.string().max(600),
  })
  .strict();

/**
 * Feature 009: the quick check command of one repository (empty clears it). It is saved only when it can be
 * started as a program with arguments, never through a shell; the reason is shown when it cannot.
 */
export async function setQuickCheck(input: unknown): Promise<ActionResult> {
  const parsed = quickCheckInput.safeParse(input);
  if (!parsed.success) return INVALID;
  const { owner, name, command } = parsed.data;
  return guarded("setQuickCheck", async () => {
    const saved = await saveQuickCheck(owner, name, command);
    if (!saved.ok) return { ok: false, message: saved.error };
    refresh("/setup/repositories");
    return { ok: true };
  });
}

/** Feature 012: the Defaults section. */
const defaultsInput = z
  .object({
    defaultVerdict: verdictSchema.optional(),
    draftLanguage: languageSchema.optional(),
  })
  .strict();

export async function saveDefaults(input: unknown): Promise<ActionResult> {
  const parsed = defaultsInput.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0].message };
  return guarded("saveDefaults", async () => {
    await updateSettings(parsed.data);
    refresh("/setup/defaults");
    return { ok: true };
  });
}

const repoLanguageInput = z
  .object({
    owner: ownerSchema,
    name: repoNameSchema,
    /** null removes the override. */
    language: languageSchema.nullable(),
  })
  .strict();

export async function saveRepoLanguage(input: unknown): Promise<ActionResult> {
  const parsed = repoLanguageInput.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0].message };
  const { owner, name, language } = parsed.data;
  return guarded("saveRepoLanguage", async () => {
    await setRepoLanguage(owner, name, language);
    refresh("/setup/defaults");
    return { ok: true };
  });
}
