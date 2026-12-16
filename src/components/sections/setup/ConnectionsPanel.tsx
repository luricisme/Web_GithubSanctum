import type { ReactNode } from "react";
import { CheckAgainButton } from "./CheckAgainButton";

// The Connections section (contracts/setup-page.md): the three rows arrive as children, each inside
// its own Suspense boundary, so a slow check does not hold the others back.
export function ConnectionsPanel({ children }: { children: ReactNode }) {
  return (
    <section
      aria-labelledby="connections-title"
      className="flex flex-col gap-6"
    >
      <header className="flex flex-col gap-1">
        <h1 id="connections-title" className="m-0 text-2xl font-bold">
          Connections
        </h1>
        <p className="m-0 text-sm text-ink-2">
          What the app needs to read your pull requests and, later, help you
          review them. Checks only read; nothing is changed.
        </p>
      </header>
      <div className="bw-t-hair border-rule">{children}</div>
      <div>
        <CheckAgainButton />
      </div>
    </section>
  );
}

// How to connect GitHub: a classic token with only two permissions, put in the project's .env.
// There is deliberately no field to type a token into.
export function TokenSteps({ envPath }: { envPath: string }) {
  return (
    <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm text-ink-2">
      <li>
        On GitHub, create a <strong>classic</strong> personal access token with
        only the <code>repo</code> and <code>read:org</code> permissions.
      </li>
      <li>
        Put it in the file{" "}
        <code className="font-mono break-all">{envPath}</code> as{" "}
        <code>GITHUB_TOKEN=</code> followed by the token.
      </li>
      <li>Restart the app, then press Check again.</li>
    </ol>
  );
}

// How to connect Jira (feature 011): the names to put in the project's .env. There is deliberately no field
// to type a value into, and no value is ever shown.
export function JiraSteps({ envPath }: { envPath: string }) {
  return (
    <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm text-ink-2">
      <li>
        In Jira, create an API token for a read-only account (Atlassian account
        settings, Security).
      </li>
      <li>
        Put these in the file{" "}
        <code className="font-mono break-all">{envPath}</code>:{" "}
        <code>JIRA_BASE_URL=</code> (your site, such as{" "}
        <code>https://your-site.atlassian.net</code>), <code>JIRA_EMAIL=</code>{" "}
        and <code>JIRA_API_TOKEN=</code>. Optional, for Zephyr test steps:{" "}
        <code>ZEPHYR_ACCESS_KEY=</code>, <code>ZEPHYR_SECRET_KEY=</code> and{" "}
        <code>ZEPHYR_BASE_URL=</code>.
      </li>
      <li>Restart the app, then press Check again.</li>
    </ol>
  );
}
