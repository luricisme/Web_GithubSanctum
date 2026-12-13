/**
 * The fixture stack: a local fixture GitHub server, a migrated and seeded database of its own, and
 * the production build of the app, bound to loopback. Playwright, Lighthouse CI and the Hallmark
 * gate start the app through it, so none of them reaches the real GitHub API or needs a token
 * (specs/003-github-connection-inbox/contracts/ci-checks.md). `npm run build` must have run first.
 *
 *   npm run stack:fixture
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { SAMPLE_NOW } from "../src/lib/inbox/sample-data";
import { buildPrFixtures } from "../tests/support/build-pr-fixtures";
import { buildSampleFixtures } from "../tests/support/seed-from-sample";
import { startFixtureServer } from "../tests/support/github-fixture-server";
import { ensureDatabase } from "../tests/support/test-database";

const APP_PORT = 3000;
const FIXTURE_PORT = 4010;
const DATABASE = "sanctum_e2e";

async function main() {
  if (!existsSync(".next/BUILD_ID")) {
    throw new Error("No production build. Run `npm run build` first.");
  }

  // The app and the seed both read these; set before any server module touches them.
  const databaseUrl = await ensureDatabase(DATABASE);
  Object.assign(process.env, {
    DATABASE_URL: databaseUrl,
    // A placeholder, not a secret: the fixture server accepts any token.
    GITHUB_TOKEN: "fixture-token",
    GITHUB_API_BASE_URL: `http://127.0.0.1:${FIXTURE_PORT}`,
    SANCTUM_BACKGROUND: "off",
    SANCTUM_FIXED_NOW: SAMPLE_NOW,
    SANCTUM_FIXTURE_TOOLS: resolve("tests/support/fixture-tools.json"),
  });

  const client = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: "drizzle" });

  // Imported after the environment is set; they read it when first used.
  const { defaultDeps, runFetch, startFetch } =
    await import("../src/server/inbox/fetch-run");

  async function seed({ empty = false }: { empty?: boolean } = {}) {
    await drizzle(client).execute(
      sql`truncate fetch_runs, pull_requests, known_repositories, scope_rules, settings, pr_detail_cache, pr_open_state, pr_viewed_files, pr_done_items, rule_sets, rule_set_repos, rules, model_settings restart identity cascade`,
    );
    if (empty) return;
    const deps = defaultDeps();
    const started = await startFetch("manual", undefined, deps);
    if (started.status !== "started") {
      throw new Error(`The seed fetch did not start: ${started.status}`);
    }
    const outcome = await runFetch(started.runId, deps);
    if (outcome.status === "failed") {
      throw new Error(`The seed fetch failed: ${outcome.errorCode}`);
    }
    // One rule set (always id 1, so /setup/rule-sets/1 is a stable address) with two made-up rules.
    // The empty seed leaves none, which is the empty state of the Rule sets section.
    const db = drizzle(client);
    await db.execute(
      sql`insert into rule_sets (name) values ('Review conventions')`,
    );
    await db.execute(
      sql`insert into rules (rule_set_id, title, severity, rationale, file_scope)
          values
            (1, 'Name things for what they hold', 'minor', 'A name is read far more often than it is written.', '[]'::jsonb),
            (1, 'Keep functions short', 'nit', 'Short functions are easier to review and to test.', '["src/**"]'::jsonb)`,
    );
  }

  const fixtureServer = await startFixtureServer({
    port: FIXTURE_PORT,
    fixtures: [
      ...buildSampleFixtures(new Date(SAMPLE_NOW)),
      ...buildPrFixtures(),
    ],
    onReset: seed,
    onAction: async (action) => {
      const db = drizzle(client);
      if (action.name === "ageOpenState") {
        // Moves every open baseline back, as if I had opened the PRs that long ago (the fixture
        // clock is fixed, so a second visit more than 30 minutes later needs this).
        const minutes = Number(action.minutes);
        if (!Number.isFinite(minutes)) throw new Error("minutes is required");
        await db.execute(
          sql`update pr_open_state set opened_at = opened_at - make_interval(mins => ${minutes})`,
        );
      } else if (action.name === "openAll") {
        // Every stored PR counts as opened a day before the fixed clock, so the inbox shows the
        // new-activity badge of the sample data.
        await db.execute(
          sql`insert into pr_open_state (node_id, opened_at)
              select node_id, ${new Date(Date.parse(SAMPLE_NOW) - 24 * 60 * 60 * 1000).toISOString()}::timestamptz
              from pull_requests on conflict do nothing`,
        );
      } else {
        throw new Error(`unknown action ${action.name}`);
      }
    },
  });
  await seed();

  const next: ChildProcess = spawn(
    process.execPath,
    [
      resolve("node_modules/next/dist/bin/next"),
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(APP_PORT),
    ],
    { stdio: "inherit", env: process.env },
  );

  let stopping = false;
  const stop = async (code: number) => {
    if (stopping) return;
    stopping = true;
    next.kill();
    await fixtureServer.close().catch(() => {});
    await client.end({ timeout: 1 }).catch(() => {});
    process.exit(code);
  };
  process.on("SIGINT", () => void stop(0));
  process.on("SIGTERM", () => void stop(0));
  next.on("exit", (code) => void stop(code ?? 0));

  // Ready when the app answers.
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${APP_PORT}/`);
      if (response.status < 500) break;
    } catch {
      // not up yet
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  console.log(
    `Fixture stack ready: http://127.0.0.1:${APP_PORT} (fixture GitHub on :${FIXTURE_PORT}, database ${DATABASE})`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
