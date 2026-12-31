import { saveKeys as saveInShell } from "@/lib/desktop/bridge";
import { FIRST_START } from "@/lib/desktop/messages";
import { savedKeys } from "@/lib/env";
import type { KeyService, SaveOutcome } from "@/lib/keys/messages";
import type { NewKeys } from "@/lib/keys/schema";
import { checkGithub } from "@/server/connections/github";
import { checkJira } from "@/server/connections/jira";
import { getDb } from "@/server/db/client";
import { appMeta } from "@/server/db/schema";

// Saving the keys the user enters (specs/014-desktop-app/contracts/keys-ui.md). Server only.

/** One read-only request to the service the keys belong to; Zephyr is not asked. */
async function check(keys: NewKeys): Promise<SaveOutcome> {
  switch (keys.service) {
    case "github": {
      const status = await checkGithub(keys.value.token);
      switch (status.kind) {
        case "connected":
        case "token_rejected":
        case "fine_grained_token":
        case "missing_scope":
        case "rate_limited":
          return status;
        default:
          return { kind: "unreachable", service: "GitHub" };
      }
    }
    case "jira": {
      const status = await checkJira(keys.value);
      if (status.kind === "connected")
        return { kind: "jira_connected", displayName: status.displayName };
      return status.kind === "rejected"
        ? { kind: "jira_rejected" }
        : { kind: "unreachable", service: "Jira" };
    }
    case "zephyr":
      return { kind: savedKeys().jira ? "zephyr_saved" : "jira_first" };
  }
}

const ACCEPTED: SaveOutcome["kind"][] = [
  "connected",
  "jira_connected",
  "zephyr_saved",
];

/** Checks the keys and saves them only when they are accepted. They are in use from the next request on. */
export async function saveKeys(keys: NewKeys): Promise<SaveOutcome> {
  const outcome = await check(keys);
  if (!ACCEPTED.includes(outcome.kind)) return outcome;
  const saved = await saveInShell(keys);
  return saved.ok ? outcome : { kind: saved.reason };
}

/** Deletes the keys of one service; false when the shell could not, and then they stay in use. */
export async function removeKeys(service: KeyService): Promise<boolean> {
  return (await saveInShell({ service, value: null })).ok;
}

/** From now on the desktop shell opens the inbox instead of the first-start screen. */
export async function finishFirstStart(): Promise<void> {
  await getDb()
    .insert(appMeta)
    .values({ key: FIRST_START, value: "done" })
    .onConflictDoNothing();
}
