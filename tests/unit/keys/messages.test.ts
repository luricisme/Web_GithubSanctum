import { describe, expect, it } from "vitest";
import { saveText, type SaveOutcome } from "@/lib/keys/messages";

// One case per sentence of specs/014-desktop-app/contracts/keys-ui.md.

const SAVED: [SaveOutcome, string][] = [
  [
    { kind: "connected", login: "octo-dev", extraScopes: [] },
    "Connected as octo-dev.",
  ],
  [
    { kind: "connected", login: "octo-dev", extraScopes: ["gist"] },
    "Connected as octo-dev. Your token also has: gist. The app needs only repo and read:org.",
  ],
  [
    { kind: "jira_connected", displayName: "Test Reviewer" },
    "Connected as Test Reviewer.",
  ],
  [
    { kind: "zephyr_saved" },
    "Saved. These values have not been tested with Zephyr.",
  ],
];

const REFUSED: [SaveOutcome, string][] = [
  [
    { kind: "token_rejected" },
    "GitHub did not accept this token. Nothing was saved.",
  ],
  [
    { kind: "fine_grained_token" },
    "This is a fine-grained token. Create a classic one. Nothing was saved.",
  ],
  [
    { kind: "missing_scope", missing: ["repo", "read:org"] },
    "The token lacks repo and read:org. Add them on GitHub, then save again. Nothing was saved.",
  ],
  [
    { kind: "rate_limited", retryAtLabel: "10 Dec 2026, 14:30" },
    "GitHub's request limit is reached. Try again after 10 Dec 2026, 14:30. Nothing was saved.",
  ],
  [
    { kind: "rate_limited", retryAtLabel: null },
    "GitHub's request limit is reached. Try again later. Nothing was saved.",
  ],
  [
    { kind: "jira_rejected" },
    "Jira did not accept the email and API token. Nothing was saved.",
  ],
  [
    { kind: "jira_first" },
    "Zephyr adds test steps to Jira issues, so save Jira first. Nothing was saved.",
  ],
  [
    { kind: "unreachable", service: "Jira" },
    "Jira could not be reached. Check your network, then try again. Nothing was saved.",
  ],
  [
    { kind: "encryption_unavailable" },
    "Windows cannot protect the key on this computer, so it was not saved.",
  ],
  [
    { kind: "write_failed" },
    "The key could not be written to the data folder, so it was not saved.",
  ],
];

describe("saveText", () => {
  it.each(SAVED)("%o", (outcome, message) => {
    expect(saveText(outcome, false)).toEqual({ ok: true, message });
    expect(saveText(outcome, true)).toEqual({ ok: true, message });
  });

  it.each(REFUSED)("%o", (outcome, message) => {
    expect(saveText(outcome, false)).toEqual({ ok: false, message });
    expect(saveText(outcome, true)).toEqual({
      ok: false,
      message: `${message} The key you had is still in use.`,
    });
  });
});
