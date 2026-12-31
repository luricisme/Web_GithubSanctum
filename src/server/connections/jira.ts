import type { JiraCredentials } from "@/lib/env";
import { cannedJiraStatus, fixtureJiraOn } from "@/server/issues/canned";
import { checkJira as realCheckJira, type JiraStatus } from "@/server/issues";

/**
 * The Jira row of Setup → Connections; the fixture stack answers from canned data. With a `candidate`
 * it is those values that are checked, not the saved ones.
 */
export async function checkJira(
  candidate?: Omit<JiraCredentials, "usedNames">,
): Promise<JiraStatus> {
  if (fixtureJiraOn()) return cannedJiraStatus(candidate !== undefined);
  return realCheckJira(
    candidate && { credentials: { ...candidate, usedNames: [] } },
  );
}
