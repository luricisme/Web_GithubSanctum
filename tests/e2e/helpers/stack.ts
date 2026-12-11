import { rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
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
