import { join } from "node:path";
import { Suspense } from "react";
import { connection } from "next/server";
import { KeyForm } from "@/components/sections/keys/KeyForm";
import {
  ConnectionRow,
  ConnectionSkeleton,
} from "@/components/sections/setup/ConnectionRow";
import {
  ConnectionsPanel,
  JiraSteps,
  TokenSteps,
} from "@/components/sections/setup/ConnectionsPanel";
import { DataFolderRow } from "@/components/sections/setup/DataFolderRow";
import { extraScopesLine, githubText } from "@/lib/connections/github-status";
import { dataFolder, isDesktop } from "@/lib/desktop/bridge";
import { savedKeys } from "@/lib/env";
import { jiraText, zephyrText } from "@/lib/issues/status";
import {
  copilotText,
  COPILOT_HELP_URL,
  gitText,
} from "@/lib/connections/tool-status";
import { copilotStatus } from "@/server/connections/copilot-status";
import { checkGit } from "@/server/connections/git";
import { checkGithub } from "@/server/connections/github";
import { checkJira } from "@/server/connections/jira";
import { readRows } from "@/server/db/inbox-store";

// Each row runs its own read-only check inside its own Suspense boundary (contracts/setup-page.md).

async function GithubRow() {
  await connection();
  const status = await checkGithub();
  const extra = extraScopesLine(status);
  const needsToken =
    status.kind === "not_connected" ||
    status.kind === "token_rejected" ||
    status.kind === "missing_scope" ||
    status.kind === "fine_grained_token";
  return (
    <ConnectionRow title="GitHub" text={githubText(status)}>
      {extra ? <p className="m-0 text-sm text-ink-2">{extra}</p> : null}
      {isDesktop() ? (
        <KeyForm service="github" saved={savedKeys().github} />
      ) : needsToken ? (
        <TokenSteps envPath={join(process.cwd(), ".env")} />
      ) : null}
    </ConnectionRow>
  );
}

async function firstInboxRepository() {
  try {
    const [row] = await readRows();
    return row ? { owner: row.owner, name: row.repo } : null;
  } catch {
    return null;
  }
}

async function GitRow() {
  await connection();
  const status = await checkGit(await firstInboxRepository());
  return <ConnectionRow title="Git" text={gitText(status)} />;
}

async function CopilotRow() {
  await connection();
  const status = await copilotStatus();
  return (
    <ConnectionRow title="Copilot CLI" text={copilotText(status)}>
      {status.kind === "not_installed" ? (
        <a
          href={COPILOT_HELP_URL}
          target="_blank"
          rel="noreferrer"
          className="w-fit text-sm text-ink underline underline-offset-4"
        >
          Setup help (opens the GitHub documentation)
        </a>
      ) : null}
    </ConnectionRow>
  );
}

async function JiraRow() {
  await connection();
  const status = await checkJira();
  return (
    <ConnectionRow title="Jira" text={jiraText(status, isDesktop())}>
      {isDesktop() ? (
        <KeyForm service="jira" saved={savedKeys().jira} />
      ) : status.kind === "not_configured" || status.kind === "rejected" ? (
        <JiraSteps envPath={join(process.cwd(), ".env")} />
      ) : null}
    </ConnectionRow>
  );
}

// Only in the desktop app (feature 014); elsewhere the Jira steps name the Zephyr variables.
async function DesktopRows() {
  await connection();
  const folder = dataFolder();
  if (!folder) return null;
  const saved = savedKeys();
  return (
    <>
      <ConnectionRow title="Zephyr" text={zephyrText(saved)}>
        {saved.jira || saved.zephyr ? (
          <KeyForm service="zephyr" saved={saved.zephyr} />
        ) : null}
      </ConnectionRow>
      <DataFolderRow path={folder} />
    </>
  );
}

export default function ConnectionsPage() {
  return (
    <ConnectionsPanel>
      <Suspense fallback={<ConnectionSkeleton title="GitHub" />}>
        <GithubRow />
      </Suspense>
      <Suspense fallback={<ConnectionSkeleton title="Git" />}>
        <GitRow />
      </Suspense>
      <Suspense fallback={<ConnectionSkeleton title="Copilot CLI" />}>
        <CopilotRow />
      </Suspense>
      <Suspense fallback={<ConnectionSkeleton title="Jira" />}>
        <JiraRow />
      </Suspense>
      <Suspense>
        <DesktopRows />
      </Suspense>
    </ConnectionsPanel>
  );
}
