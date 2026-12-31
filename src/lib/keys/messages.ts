import {
  extraScopesLine,
  type GithubStatus,
} from "@/lib/connections/github-status";
import { visibleEscapes } from "@/lib/pr/text";

// The fields and sentences of the key forms (specs/014-desktop-app/contracts/keys-ui.md). Pure, and
// never given a value the user entered.

/** Every field with the name the user sees; `secret` ones are emptied after each answer. */
export const KEY_FIELDS = {
  github: [{ name: "token", label: "GitHub token", secret: true }],
  jira: [
    { name: "baseUrl", label: "Jira address", secret: false },
    { name: "email", label: "Jira email", secret: false },
    { name: "apiToken", label: "Jira API token", secret: true },
  ],
  zephyr: [
    { name: "baseUrl", label: "Zephyr address", secret: false },
    { name: "accessKey", label: "Zephyr access key", secret: true },
    { name: "secretKey", label: "Zephyr secret key", secret: true },
  ],
} as const;

export type KeyService = keyof typeof KEY_FIELDS;

export const KEY_NAME: Record<KeyService, string> = {
  github: "GitHub",
  jira: "Jira",
  zephyr: "Zephyr",
};

/** What stops working, for the dialog that asks before a removal. */
export const REMOVAL: Record<KeyService, string> = {
  github:
    "The key is deleted from this computer. Until you enter another one, the app cannot fetch pull requests or send reviews.",
  jira: "The address, email and API token are deleted from this computer. AI reviews then run without Jira issues, and saved Zephyr keys are kept but not used.",
  zephyr:
    "The address and both keys are deleted from this computer. Jira issues then come without their Zephyr test steps.",
};

export type SaveOutcome =
  | Extract<
      GithubStatus,
      { kind: "connected" | "token_rejected" | "fine_grained_token" }
    >
  | Extract<GithubStatus, { kind: "missing_scope" | "rate_limited" }>
  | { kind: "jira_connected"; displayName: string }
  | { kind: "jira_rejected" }
  | { kind: "jira_first" }
  | { kind: "zephyr_saved" }
  | { kind: "unreachable"; service: "GitHub" | "Jira" }
  | { kind: "encryption_unavailable" }
  | { kind: "write_failed" };

export const NOT_AVAILABLE =
  "Keys are entered here only in the desktop app. This copy reads them from its .env file.";
export const NO_ANSWER =
  "The app did not answer. Start it again, then check whether the key was saved.";
export const NO_ANSWER_REMOVE =
  "The app did not answer. Start it again, then check whether the key was removed.";
export const REMOVE_FAILED =
  "The data folder could not be written to, so the key was not removed and is still in use.";
export const ZEPHYR_SAVED =
  "Saved. These values have not been tested with Zephyr.";

function refusal(outcome: SaveOutcome): string | null {
  switch (outcome.kind) {
    case "token_rejected":
      return "GitHub did not accept this token. Nothing was saved.";
    case "fine_grained_token":
      return "This is a fine-grained token. Create a classic one. Nothing was saved.";
    case "missing_scope":
      return `The token lacks ${outcome.missing.join(" and ")}. Add them on GitHub, then save again. Nothing was saved.`;
    case "rate_limited":
      return `GitHub's request limit is reached. Try again ${outcome.retryAtLabel ? `after ${outcome.retryAtLabel}` : "later"}. Nothing was saved.`;
    case "jira_rejected":
      return "Jira did not accept the email and API token. Nothing was saved.";
    case "jira_first":
      return "Zephyr adds test steps to Jira issues, so save Jira first. Nothing was saved.";
    case "unreachable":
      return `${outcome.service} could not be reached. Check your network, then try again. Nothing was saved.`;
    case "encryption_unavailable":
      return "Windows cannot protect the key on this computer, so it was not saved.";
    case "write_failed":
      return "The key could not be written to the data folder, so it was not saved.";
    default:
      return null;
  }
}

/** The answer to a save. `hadKey`: this service had a saved key before. */
export function saveText(
  outcome: SaveOutcome,
  hadKey: boolean,
): { ok: boolean; message: string } {
  const refused = refusal(outcome);
  if (refused)
    return {
      ok: false,
      message: hadKey ? `${refused} The key you had is still in use.` : refused,
    };
  switch (outcome.kind) {
    case "connected":
      return {
        ok: true,
        message: [`Connected as ${outcome.login}.`, extraScopesLine(outcome)]
          .filter(Boolean)
          .join(" "),
      };
    case "jira_connected":
      return {
        ok: true,
        message: `Connected as ${visibleEscapes(outcome.displayName)}.`,
      };
    default:
      return { ok: true, message: ZEPHYR_SAVED };
  }
}
