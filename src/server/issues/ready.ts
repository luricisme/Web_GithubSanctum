import { getJiraCredentials } from "@/lib/env";
import { cannedJiraReady, fixtureJiraOn } from "./canned";

/**
 * The Jira site (an origin) when the Jira values are present, else null. No network call: whether Jira
 * accepts them is the Jira row's business (spec FR-003). The fixture stack answers from canned data.
 */
export function jiraBaseUrl(): string | null {
  if (fixtureJiraOn())
    return cannedJiraReady() ? "https://jira.example.invalid" : null;
  const found = getJiraCredentials();
  return "missing" in found ? null : found.baseUrl;
}
