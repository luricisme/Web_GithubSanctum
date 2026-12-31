// Used by src/server/exec.ts and by the desktop shell, which starts the server without them.
//
// gh reads GITHUB_TOKEN in preference to its own sign-in, and loadEnvFile puts the app's token in
// process.env, so every child would inherit it. The app never passes a token to a CLI
// (constitution XIII), so these are removed from the child's environment.
// COPILOT_GITHUB_TOKEN is the one Copilot itself reads before its own sign-in, and the two
// COPILOT_PROVIDER_* variables carry a bring-your-own-key secret (feature 005, research R4).
export const TOKEN_VARIABLES = new Set([
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
  "COPILOT_GITHUB_TOKEN",
  "COPILOT_PROVIDER_API_KEY",
  "COPILOT_PROVIDER_BEARER_TOKEN",
  // Feature 011: the read-only Jira and Zephyr values (constitution XIII 1.5.0), and the two aliases the
  // Jira credentials may be read from, are server-only like the GitHub token.
  "JIRA_BASE_URL",
  "JIRA_EMAIL",
  "JIRA_API_TOKEN",
  "EMAIL",
  "API_TOKEN",
  "ZEPHYR_ACCESS_KEY",
  "ZEPHYR_SECRET_KEY",
  "ZEPHYR_BASE_URL",
]);
