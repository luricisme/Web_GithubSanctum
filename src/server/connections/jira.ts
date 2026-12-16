import { cannedJiraStatus, fixtureJiraOn } from "@/server/issues/canned";
import { checkJira as realCheckJira, type JiraStatus } from "@/server/issues";

/** The Jira row of Setup → Connections; the fixture stack answers from canned data. */
export async function checkJira(): Promise<JiraStatus> {
  return fixtureJiraOn() ? cannedJiraStatus() : realCheckJira();
}
