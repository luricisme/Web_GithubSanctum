import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import type { GithubClient } from "@/server/github";
import { runFetch, startFetch, type FetchDeps } from "@/server/inbox/fetch-run";

// SC-005: the token string never reaches a stored value or a log, even when the code that handles a
// failure is handed an error that carries it.

const db = getDb();
const TOKEN = `ghp_${"A1b2C3d4E5".repeat(4)}`;

const deps = (error: unknown): FetchDeps => ({
  getClient: () => ({}) as GithubClient,
  now: () => new Date("2026-12-10T06:00:00.000Z"),
  deadlineMs: 5_000,
  ops: {
    getViewer: async () => {
      throw error;
    },
    listAccessibleRepositories: async () => ({
      repositories: [],
      ssoOrganizations: [],
    }),
    fetchInboxPullRequests: async () => ({
      mine: [],
      review: [],
      ssoOrganizations: [],
      capped: false,
      partial: [],
    }),
  },
});

beforeEach(async () => {
  await db.execute(sql`delete from fetch_runs`);
  await db.execute(sql`delete from pull_requests`);
  await db.execute(sql`delete from known_repositories`);
});

afterAll(async () => {
  await db.execute(sql`delete from fetch_runs`);
  await db.$client.end();
});

async function everythingStored(): Promise<string> {
  const tables = [
    "fetch_runs",
    "pull_requests",
    "known_repositories",
    "scope_rules",
    "settings",
  ];
  const parts: string[] = [];
  for (const table of tables) {
    const rows = await db.execute(
      sql.raw(`select row_to_json(t)::text as row from ${table} t`),
    );
    parts.push(...rows.map((row) => String(row.row)));
  }
  return parts.join("\n");
}

it("keeps a token out of every table and out of the log when a failure carries it", async () => {
  const logged: string[] = [];
  const spies = (["log", "info", "warn", "error"] as const).map((method) =>
    vi
      .spyOn(console, method)
      .mockImplementation(
        (...args: unknown[]) => void logged.push(args.join(" ")),
      ),
  );
  try {
    const failing = deps(
      new Error(`request to https://api.github.com failed with ${TOKEN}`),
    );
    const started = await startFetch("manual", undefined, failing);
    if (started.status !== "started") throw new Error("not started");
    const outcome = await runFetch(started.runId, failing);
    expect(outcome.status).toBe("failed");

    expect(await everythingStored()).not.toContain(TOKEN);
    expect(logged.join("\n")).not.toContain(TOKEN);
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
});
