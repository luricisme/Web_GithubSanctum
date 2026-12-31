import type { ReactNode } from "react";
import type { KeyService } from "@/lib/keys/messages";

// How to create each key. Setup → Connections shows the same sentences above its .env steps.

export function GithubKeyHelp() {
  return (
    <>
      On GitHub, create a <strong>classic</strong> personal access token with
      only the <code>repo</code> and <code>read:org</code> permissions.
    </>
  );
}

export function JiraKeyHelp() {
  return (
    <>
      In Jira, create an API token for a read-only account (Atlassian account
      settings, Security).
    </>
  );
}

const LINK = "text-ink underline underline-offset-4";

export const KEY_HELP: Record<KeyService, ReactNode> = {
  github: (
    <>
      <GithubKeyHelp />{" "}
      <a
        className={LINK}
        href="https://github.com/settings/tokens/new?description=GithubSanctum&scopes=repo,read:org"
        target="_blank"
        rel="noreferrer"
      >
        Create it on GitHub
      </a>{" "}
      (opens your browser with both permissions chosen).
    </>
  ),
  jira: (
    <>
      Adds the Jira issues a pull request names to its AI review.{" "}
      <JiraKeyHelp /> The address is your site, such as{" "}
      <code className="wrap-break-word">https://your-site.atlassian.net</code>.
    </>
  ),
  zephyr: (
    <>
      Adds the Zephyr Squad test steps of those issues. Create an access key and
      a secret key in Zephyr&apos;s settings in Jira. The address of Zephyr
      Squad Cloud is{" "}
      <code className="wrap-break-word">
        https://prod-api.zephyr4jiracloud.com/connect
      </code>
      .
    </>
  ),
};
