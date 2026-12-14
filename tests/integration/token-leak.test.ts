import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import type { GithubClient } from "@/server/github";
import { runFetch, startFetch, type FetchDeps } from "@/server/inbox/fetch-run";
import { loadPrPage } from "@/server/pr/load";
import { recordActivity } from "@/server/review/activity";
import { editComment } from "@/server/review/edit";
import { ensureDraft, insertComments } from "@/server/review/store";
import {
  SAMPLE_NODE_ID,
  SAMPLE_REF,
  sampleDetail,
} from "../support/pr-detail-sample";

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
  await db.execute(sql`delete from pr_detail_cache`);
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
    "pr_detail_cache",
    "pr_open_state",
    "pr_viewed_files",
    "pr_done_items",
    // Feature 007: the review draft, its runs, the outcomes and the activity log.
    "review_drafts",
    "draft_comments",
    "review_runs",
    "finding_outcomes",
    "activity_entries",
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

it("keeps a token out of the PR page result, the stored copy and the log when a load fails with it", async () => {
  const [run] = await db.execute(
    sql`insert into fetch_runs (trigger, started_at, status) values ('manual', now(), 'success') returning id`,
  );
  await db.execute(
    sql`insert into pull_requests
        (list, node_id, owner, repo, number, title, url, author_login, head_ref, base_ref,
         is_draft, ci_state, review_state, updated_at, run_id)
        values ('mine', ${SAMPLE_NODE_ID}, 'lumen-works', 'billing-api', 482, 't',
                'https://github.com/lumen-works/billing-api/pull/482', 'me', 'h', 'b',
                false, 'none', 'pending', now(), ${run.id})`,
  );
  const logged: string[] = [];
  const spies = (["log", "info", "warn", "error"] as const).map((method) =>
    vi
      .spyOn(console, method)
      .mockImplementation(
        (...args: unknown[]) => void logged.push(args.join(" ")),
      ),
  );
  const base = {
    getClient: () => ({}) as GithubClient,
    now: () => new Date("2026-12-11T08:00:00.000Z"),
    getDb: () => db,
  };
  try {
    const live = await loadPrPage(SAMPLE_REF, {
      ...base,
      fetchPrDetail: async () => ({
        kind: "open",
        detail: sampleDetail(),
        partial: [],
      }),
    });
    const failed = await loadPrPage(SAMPLE_REF, {
      ...base,
      fetchPrDetail: async () => {
        throw new Error(
          `request failed with ${TOKEN} at https://api.github.com`,
        );
      },
    });
    expect(failed.result).toBe("ready_stored");
    expect(JSON.stringify([live, failed])).not.toContain(TOKEN);
    expect(await everythingStored()).not.toContain(TOKEN);
    expect(logged.join("\n")).not.toContain(TOKEN);
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
});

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

it("keeps a token out of the review tables, whether the AI wrote it, I typed it or an activity entry carries it", async () => {
  await db.execute(sql`delete from review_drafts`);
  await db.execute(sql`delete from activity_entries`);
  await ensureDraft(
    "N_leak",
    { owner: "acme", repo: "web", number: 3 },
    "review",
  );
  const [row] = await insertComments("N_leak", [
    {
      source: "ai",
      path: "a.ts",
      side: "RIGHT",
      line: 1,
      anchoredOid: "a".repeat(40),
      ruleTitle: `rule ${TOKEN}`,
      explanation: `why ${TOKEN}`,
      body: `fix ${TOKEN}`,
      suggestion: `const t = "${TOKEN}";`,
    },
  ]);
  await editComment({
    id: row.id,
    expectedVersion: row.version,
    body: `typed ${TOKEN}`,
  });
  await expect(
    recordActivity(db, {
      kind: "clone",
      owner: "acme",
      repo: "web",
      what: "Cloned",
      where: `C:/repos ${TOKEN}`,
      source: "user",
    }),
  ).rejects.toThrow();
  expect(await everythingStored()).not.toContain(TOKEN);
  await db.execute(sql`delete from review_drafts`);
});
