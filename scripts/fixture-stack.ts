/**
 * The fixture stack: a local fixture GitHub server, a migrated and seeded database of its own, and
 * the production build of the app, bound to loopback. Playwright, Lighthouse CI and the Hallmark
 * gate start the app through it, so none of them reaches the real GitHub API or needs a token
 * (specs/003-github-connection-inbox/contracts/ci-checks.md). `npm run build` must have run first.
 *
 *   npm run stack:fixture
 *   npm run stack:fixture -- --desktop   (as in the desktop app, with only a GitHub key saved)
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { FIRST_START } from "../src/lib/desktop/messages";
import { SAMPLE_NOW } from "../src/lib/inbox/sample-data";
import { buildPrFixtures, f2Files } from "../tests/support/build-pr-fixtures";
import { parsePatch } from "../src/lib/pr/patch";
import { buildSampleFixtures } from "../tests/support/seed-from-sample";
import { startFixtureServer } from "../tests/support/github-fixture-server";
import {
  clearFixtureDesktop,
  setFixtureDesktop,
} from "../tests/e2e/helpers/stack";
import { ensureDatabase } from "../tests/support/test-database";

const APP_PORT = Number(process.env.E2E_PORT ?? 3000);
const FIXTURE_PORT = 4010;
const DATABASE = "sanctum_e2e";

async function main() {
  if (!existsSync(".next/BUILD_ID")) {
    throw new Error("No production build. Run `npm run build` first.");
  }

  // An earlier run may have been stopped before it could clean up.
  if (process.argv.includes("--desktop"))
    setFixtureDesktop({ github: { token: "fixture-token" } });
  else clearFixtureDesktop();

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
      sql`truncate fetch_runs, pull_requests, known_repositories, scope_rules, settings, pr_detail_cache, pr_open_state, pr_viewed_files, pr_done_items, rule_sets, rule_set_repos, rules, model_settings, review_drafts, review_runs, finding_outcomes, activity_entries, linked_issue_repos, resolve_runs, resolve_proposals, resolve_pushes, resolve_replies restart identity cascade`,
    );
    await drizzle(client).execute(
      sql`delete from app_meta where key = ${FIRST_START}`,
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
      } else if (action.name === "seedRuleSets") {
        // `count` more rule sets, so the closed Rule sets field can be measured with 1 and with 50 (feature 015).
        await db.execute(
          sql`with added as (
                insert into rule_sets (name)
                select 'Extra rule set ' || n from generate_series(1, ${Number(action.count)}::int) n
                returning id
              )
              insert into rules (rule_set_id, title, severity, rationale, file_scope)
              select id, 'Extra rule', 'nit', 'Made up for the fixture stack.', '[]'::jsonb from added`,
        );
      } else if (action.name === "seedReviewSetup") {
        // Two models ticked, one chosen as the Review default, so the run panel is usable (feature 007).
        // The model list is the last good read, as Setup, Models stores it.
        const models = [
          {
            id: "claude-sonnet-5.5",
            name: "Claude Sonnet 5.5",
            description: "Balanced",
            usage: "1x",
            enabled: true,
            isDefault: true,
          },
          {
            id: "claude-haiku-4.5",
            name: "Claude Haiku 4.5",
            description: "Fast and light",
            usage: "0.33x",
            enabled: true,
            isDefault: false,
          },
        ];
        await db.execute(sql`delete from model_settings`);
        await db.execute(
          sql`insert into model_settings (id, ticked, review_default, resolve_default, last_list, listed_at)
              values (1, ${JSON.stringify(models.map((m) => m.id))}::jsonb, 'claude-sonnet-5.5', 'claude-sonnet-5.5',
                      ${JSON.stringify({ models, currentModelId: "claude-sonnet-5.5", skipped: 0 })}::jsonb, now())`,
        );
      } else if (action.name === "seedReviewDraft") {
        // `stale`: the comments were made against an earlier head (feature 007, US5).
        const anchoredAt = action.stale === true ? "0".repeat(40) : null;
        // A draft on F2 (a PR awaiting my review) with one comment of each source, on lines the diff
        // really has, so the review states can be looked at without running a review (feature 007).
        const f2 = buildPrFixtures().find(
          (f) =>
            f.request.operation === "ReviewTarget" &&
            (f.request.variables as { number?: number } | undefined)?.number ===
              1207,
        );
        const node = (
          f2?.response.body as {
            data: {
              repository: { pullRequest: { id: string; headRefOid: string } };
            };
          }
        ).data.repository.pullRequest;
        const file = f2Files().find(
          (x) => x.filename === "src/checkout/schema.ts",
        );
        const line = file?.patch
          ? parsePatch(file.patch)[0].lines.find((l) => l.kind === "add")
              ?.newLine
          : null;
        if (!line) throw new Error("F2 has no added line to comment on");
        await db.execute(
          sql`delete from review_drafts where node_id = ${node.id}`,
        );
        await db.execute(
          sql`insert into review_drafts (node_id, owner, repo, number, mode) values (${node.id}, 'lumen-works', 'web-app', 1207, 'review')`,
        );
        const rows: [
          string,
          string,
          string | null,
          string | null,
          string | null,
        ][] = [
          [
            "ai",
            "major",
            "Name things for what they hold",
            "Review conventions",
            "This name says nothing about what it holds.",
          ],
          ["mine", "", null, null, "I would split this into two functions."],
          [
            "github_pending",
            "",
            null,
            null,
            "Started on github.com: is this exported on purpose?",
          ],
        ];
        for (const [i, [source, severity, rule, set, body]] of rows.entries()) {
          await db.execute(
            sql`insert into draft_comments (node_id, source, path, side, line, anchored_oid, severity, rule_title, rule_set_name, explanation, body)
                values (${node.id}, ${source}, 'src/checkout/schema.ts', 'RIGHT', ${line + i}, ${anchoredAt ?? node.headRefOid}, ${severity || null}, ${rule}, ${set},
                        ${source === "ai" ? "A canned explanation for the screenshots." : ""}, ${body})`,
          );
        }
      } else if (action.name === "seedLargeDraft") {
        // 50 comments on the first line of a 460-line file of F6 (harbor-co/atlas#5000, 300 files, not in
        // my inbox), to measure the Files changed view with a real draft (feature 007, INP).
        await db.execute(
          sql`delete from review_drafts where node_id = 'PR_big-5000'`,
        );
        await db.execute(
          sql`insert into review_drafts (node_id, owner, repo, number, mode) values ('PR_big-5000', 'harbor-co', 'atlas', 5000, 'review')`,
        );
        for (let line = 1; line <= 50; line += 1) {
          await db.execute(
            sql`insert into draft_comments (node_id, source, path, side, line, anchored_oid, severity, rule_title, rule_set_name, explanation, body)
                values ('PR_big-5000', ${line % 3 === 0 ? "mine" : "ai"}, 'src/modules/m007/file7.ts', 'RIGHT', ${line}, ${"5".repeat(40)},
                        ${line % 3 === 0 ? null : "minor"}, ${line % 3 === 0 ? null : "Keep functions short"}, ${line % 3 === 0 ? null : "Review conventions"},
                        ${line % 3 === 0 ? "" : "A canned explanation."}, ${`Comment number ${line} on this line.`})`,
          );
        }
      } else if (action.name === "seedBlockedComment") {
        // A comment of mine on a line that is not in F2's diff: Submit must refuse it until it is dropped.
        const f2 = buildPrFixtures().find(
          (f) =>
            f.request.operation === "ReviewTarget" &&
            !f.variant &&
            (f.request.variables as { number?: number } | undefined)?.number ===
              1207,
        );
        const node = (
          f2?.response.body as {
            data: {
              repository: { pullRequest: { id: string; headRefOid: string } };
            };
          }
        ).data.repository.pullRequest;
        await db.execute(
          sql`insert into draft_comments (node_id, source, path, side, line, anchored_oid, body)
              values (${node.id}, 'mine', 'src/checkout/schema.ts', 'RIGHT', 999, ${node.headRefOid}, 'A comment on a line that is gone.')`,
        );
      } else if (action.name === "seedClosedDraft") {
        // A draft kept read-only after its PR closed, closed ten days before the fixed clock (feature 007).
        const closed = new Date(
          Date.parse(SAMPLE_NOW) - 10 * 24 * 60 * 60 * 1000,
        ).toISOString();
        await db.execute(
          sql`delete from review_drafts where node_id = 'PR_closed-draft'`,
        );
        await db.execute(
          sql`insert into review_drafts (node_id, owner, repo, number, mode, state, closed_at)
              values ('PR_closed-draft', 'lumen-works', 'billing-api', 4040, 'review', 'closed_readonly', ${closed}::timestamptz)`,
        );
        for (const [i, body] of [
          "Rename this before it ships.",
          "Is this call needed on every request?",
        ].entries()) {
          await db.execute(
            sql`insert into draft_comments (node_id, source, path, side, line, anchored_oid, body)
                values ('PR_closed-draft', ${i === 0 ? "ai" : "mine"}, 'src/billing/invoice.ts', 'RIGHT', ${10 + i}, ${"1".repeat(40)}, ${body})`,
          );
        }
      } else if (action.name === "seedEndedPrDraft") {
        // An OPEN draft with one unsent comment on F4 (harbor-co/atlas#475), which is merged in the fixture:
        // opening that PR finds it ended and must keep the draft read-only (feature 007, research R11).
        await db.execute(
          sql`delete from review_drafts where node_id = 'PR_mine-03'`,
        );
        await db.execute(
          sql`insert into review_drafts (node_id, owner, repo, number, mode) values ('PR_mine-03', 'harbor-co', 'atlas', 475, 'review')`,
        );
        await db.execute(
          sql`insert into draft_comments (node_id, source, path, side, line, anchored_oid, body)
              values ('PR_mine-03', 'mine', 'src/tiles/cache.ts', 'RIGHT', 7, ${"2".repeat(40)}, 'Remember to invalidate on zoom.')`,
        );
      } else if (action.name === "seedHostileDraft") {
        // A self-review draft on F3 (my PR with hostile text) whose comments hold markup, links and
        // control characters, to prove the page shows them as plain text (spec FR-040, SC-009).
        const path = `src/${"a-very-long-directory-name/".repeat(8)}dialog.tsx`;
        await db.execute(
          sql`delete from review_drafts where node_id = 'PR_mine-02'`,
        );
        await db.execute(
          sql`insert into review_drafts (node_id, owner, repo, number, mode) values ('PR_mine-02', 'lumen-works', 'web-app', 479, 'self')`,
        );
        const hostile =
          '<img src=x onerror="window.__pwned=1"> <script>window.__pwned=1</script> [click](javascript:alert(1)) ![x](https://evil.test/p.png) <a href="javascript:alert(1)">link</a>';
        await db.execute(
          sql`insert into draft_comments (node_id, source, path, side, line, anchored_oid, severity, rule_title, rule_set_name, explanation, body, suggestion)
              values ('PR_mine-02', 'ai', ${path}, 'RIGHT', 1, ${"0".repeat(40)}, 'major', '<b>rule</b> <script>1</script>', '<i>set</i>',
                      ${"<style>*{display:none}</style> because " + hostile}, ${hostile}, '<script>window.__pwned=1</script>')`,
        );
      } else if (action.name === "seedLinkedIssues") {
        // "Fetch linked Jira issues" on for F2's repository (feature 011); F2's review target names ABC-7,
        // GHO-1 and FOR-2 in its body.
        await db.execute(
          sql`insert into linked_issue_repos (owner, name) values ('lumen-works', 'web-app') on conflict do nothing`,
        );
      } else if (action.name === "seedActivity") {
        // Feature 010: one write of each type (one failed), and findings of a seeded and a removed rule.
        await db.execute(sql`delete from activity_entries`);
        await db.execute(sql`delete from finding_outcomes`);
        await db.execute(
          sql`insert into activity_entries (at, kind, owner, repo, number, what, where_text, source, detail, result) values
            ('2026-01-05T09:00:00Z', 'review_submitted', 'lumen-works', 'web-app', 1207, 'Posted a review (comment) with 2 comments', 'https://github.com/lumen-works/web-app/pull/1207#pullrequestreview-1', 'run 1, claude-sonnet-5.5', '{}', 'ok'),
            ('2026-01-05T09:10:00Z', 'commit_pushed', 'lumen-works', 'billing-api', 482, 'Commit made but not pushed', 'lumen-works/billing-api#482', 'proposals 1', '{"reason":"push_branch_moved"}', 'failed'),
            ('2026-01-06T10:00:00Z', 'thread_reply', 'lumen-works', 'billing-api', 482, 'Replied on a review thread', 'lumen-works/billing-api#482', 'proposals 2', '{}', 'ok'),
            ('2026-01-06T10:01:00Z', 'thread_resolved', 'lumen-works', 'billing-api', 482, 'Resolved a review thread', 'lumen-works/billing-api#482', 'reply 1', '{}', 'ok'),
            ('2026-01-06T11:00:00Z', 'quick_check', 'lumen-works', 'billing-api', 482, 'Ran the quick check', 'lumen-works/billing-api#482', 'user', '{"status":"passed"}', 'ok')`,
        );
        await db.execute(
          sql`insert into finding_outcomes (comment_id, owner, repo, number, rule_title, rule_set_name, outcome, reason) values
            (9001, 'lumen-works', 'web-app', 1207, 'Name things for what they hold', 'Review conventions', 'posted', null),
            (9002, 'lumen-works', 'web-app', 1207, 'Name things for what they hold', 'Review conventions', 'deleted', 'wrong'),
            (9003, 'lumen-works', 'web-app', 1207, 'A rule I removed', 'Review conventions', 'left_unposted', null)`,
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
