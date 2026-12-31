import { rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { KeySet } from "../../../src/lib/desktop/messages";
import type {
  FixtureMode,
  LoggedRequest,
} from "../../support/github-fixture-server";
import type { FixtureVariant } from "../../support/fixtures";

const TOOLS_OVERRIDE = resolve("tests/support/fixture-tools.override.json");

type CannedTool = { exitCode?: number; stdout?: string; stderr?: string };

/** Replaces the canned tool results (git, gh, copilot, ...) until `clearFixtureTools`. */
export function setFixtureTools(table: Record<string, CannedTool>): void {
  writeFileSync(TOOLS_OVERRIDE, JSON.stringify(table));
}

const JIRA_OVERRIDE = resolve("tests/support/fixture-jira.override.json");

/** Switches the canned Jira answers (feature 011) until `clearFixtureJira`. */
export function setFixtureJira(
  mode: "connected" | "not_configured" | "unauthorized",
): void {
  writeFileSync(JIRA_OVERRIDE, JSON.stringify({ mode }));
}

export function clearFixtureJira(): void {
  rmSync(JIRA_OVERRIDE, { force: true });
}

const DESKTOP_OVERRIDE = resolve("tests/support/fixture-desktop.override.json");

/** The app behaves as in the desktop app (feature 014), with these keys saved, until `clearFixtureDesktop`. */
export function setFixtureDesktop(keys: Omit<KeySet, "version"> = {}): void {
  writeFileSync(DESKTOP_OVERRIDE, JSON.stringify({ version: 1, ...keys }));
}

export function clearFixtureDesktop(): void {
  rmSync(DESKTOP_OVERRIDE, { force: true });
}

export function clearFixtureTools(): void {
  rmSync(TOOLS_OVERRIDE, { force: true });
}

// Controls the fixture stack (scripts/fixture-stack.ts) from a test: make the fixture GitHub
// misbehave, put the database back to the seeded state, and read what GitHub was asked.
// Tests that change shared state are tagged @stateful and run one at a time (package.json).

const FIXTURE = "http://127.0.0.1:4010";

export async function setFixtureMode(mode: FixtureMode): Promise<void> {
  const response = await fetch(`${FIXTURE}/__control`, {
    method: "POST",
    body: JSON.stringify({ mode }),
  });
  if (!response.ok)
    throw new Error(`Could not set the fixture mode to ${mode}`);
}

/**
 * Switches the fixture GitHub to the `later` data (a second round: one more comment, review and
 * commit) or back to the `plain` data; `resetStack` also returns to `plain`.
 */
export async function setFixtureVariant(
  variant: FixtureVariant,
): Promise<void> {
  const response = await fetch(`${FIXTURE}/__control`, {
    method: "POST",
    body: JSON.stringify({ variant }),
  });
  if (!response.ok)
    throw new Error(`Could not set the fixture variant to ${variant}`);
}

/** Feature 009: what the fixture GitHub was asked to write (thread replies, resolves, PR comments), with variables. */
export async function fixtureWrites(): Promise<
  { operation: string; variables: Record<string, unknown> }[]
> {
  const response = await fetch(`${FIXTURE}/__writes`);
  return (await response.json()) as {
    operation: string;
    variables: Record<string, unknown>;
  }[];
}

/** Feature 009: makes the thread reply of the fixture GitHub fail (403) or lose its answer, until `resetStack`. */
export async function setFixtureWriteMode(
  writeMode: "ok" | "reply_403" | "reply_drop",
): Promise<void> {
  const response = await fetch(`${FIXTURE}/__control`, {
    method: "POST",
    body: JSON.stringify({ writeMode }),
  });
  if (!response.ok)
    throw new Error(`Could not set the write mode to ${writeMode}`);
}

/** Clears the mode and the request log and re-seeds the database (or only clears it). */
export async function resetStack(
  options: { empty?: boolean } = {},
): Promise<void> {
  const response = await fetch(
    `${FIXTURE}/__reset${options.empty ? "?empty=1" : ""}`,
    { method: "POST" },
  );
  if (!response.ok) throw new Error("Could not reset the fixture stack");
}

export async function fixtureLog(): Promise<LoggedRequest[]> {
  const response = await fetch(`${FIXTURE}/__log`);
  return (await response.json()) as LoggedRequest[];
}

/**
 * Changes the stack's own database for a test (the fixture clock is fixed, so some states cannot
 * be reached by waiting): `ageOpenState` moves every open baseline back by `minutes`, and
 * `openAll` records every stored PR as opened a day before the fixed clock.
 */
export async function fixtureAction(
  action:
    | { name: "ageOpenState"; minutes: number }
    | { name: "openAll" }
    | { name: "seedReviewSetup" }
    | { name: "seedHostileDraft" }
    | { name: "seedReviewDraft"; stale?: boolean }
    | { name: "seedClosedDraft" }
    | { name: "seedEndedPrDraft" }
    | { name: "seedBlockedComment" }
    | { name: "seedLargeDraft" }
    | { name: "seedLinkedIssues" }
    | { name: "seedActivity" }
    | { name: "seedQuickCheck"; owner: string; repo: string; command: string },
): Promise<void> {
  const response = await fetch(`${FIXTURE}/__action`, {
    method: "POST",
    body: JSON.stringify(action),
  });
  if (!response.ok) throw new Error(`Could not run ${action.name}`);
}

/** Gives me a pending review on a PR of the fixture GitHub (or removes it with `null`), as github.com would. */
export async function setFixturePendingReview(
  key: string,
  review: {
    id: number;
    body: string;
    comments: Record<string, unknown>[];
  } | null,
): Promise<void> {
  const response = await fetch(`${FIXTURE}/__control`, {
    method: "POST",
    body: JSON.stringify({ pending: { key, review } }),
  });
  if (!response.ok) throw new Error("Could not set the pending review");
}

/** Gives me an already submitted review on a PR (on an earlier commit), and sets what `compare` answers. */
export async function setFixturePriorReview(
  key: string,
  commitId: string,
  compare: "ahead" | "diverged" | "gone" = "ahead",
): Promise<void> {
  const response = await fetch(`${FIXTURE}/__control`, {
    method: "POST",
    body: JSON.stringify({ prior: { key, commit_id: commitId }, compare }),
  });
  if (!response.ok) throw new Error("Could not set the prior review");
}
