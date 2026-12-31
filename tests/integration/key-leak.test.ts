import type { AddressInfo } from "node:net";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SaveKeysResult } from "@/app/welcome/actions";
import { getDb } from "@/server/db/client";
import { childEnv } from "@/server/exec";
import { runFetch, startFetch } from "@/server/inbox/fetch-run";
import { installBridge, removeBridge } from "../support/desktop-bridge";
import {
  startFixtureServer,
  type FixtureServer,
} from "../support/github-fixture-server";
import { answer } from "../support/github-test-client";

// SC-004: a key entered in the desktop app reaches the shell and the service, and nothing else: no
// table, no log line, no answer to the window, no child process. Page content is searched in
// tests/e2e/setup-keys.spec.ts, and the files of the data folder in scripts/desktop-smoke.ts.

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const KEYS = {
  github: { token: "fixture-key-github" },
  jira: {
    baseUrl: "https://jira.example.invalid",
    email: "key-owner@example.invalid",
    apiToken: "fixture-key-jira",
  },
  zephyr: {
    baseUrl: "https://zephyr.example.invalid",
    accessKey: "fixture-key-access",
    secretKey: "fixture-key-secret",
  },
};
const SECRETS = [
  KEYS.github.token,
  KEYS.jira.email,
  KEYS.jira.apiToken,
  KEYS.zephyr.accessKey,
  KEYS.zephyr.secretKey,
];

const user = answer(
  { method: "GET", path: "/user" },
  { login: "octo-dev" },
  { headers: { "x-oauth-scopes": "repo, read:org" } },
);

/** The shell must not get a question. */
const NOT_ASKED = Symbol("not asked");

const db = getDb();
let github: FixtureServer;
let shell: ReturnType<typeof installBridge>;
let logged: string[];

beforeEach(async () => {
  await db.execute(sql`delete from fetch_runs`);
  github = await startFixtureServer({
    port: 0,
    // Each answer is given once: two saves are checked, and the fetch after them fails.
    fixtures: [user, user],
  });
  const { port } = github.server.address() as AddressInfo;
  vi.stubEnv("GITHUB_API_BASE_URL", `http://127.0.0.1:${port}`);
  // Jira accepts once, then fails with an error that carries what was sent.
  vi.stubGlobal("fetch", withJira(globalThis.fetch));
  shell = installBridge();
  logged = [];
  for (const method of ["log", "info", "warn", "error"] as const)
    vi.spyOn(console, method).mockImplementation(
      (...args: unknown[]) => void logged.push(args.map(String).join(" ")),
    );
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  removeBridge();
  await github.close();
});
afterAll(async () => {
  await db.execute(sql`delete from fetch_runs`);
  await db.$client.end();
});

function withJira(send: typeof fetch) {
  let asked = 0;
  return async (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).startsWith(KEYS.jira.baseUrl)) return send(input, init);
    if (asked++ > 0)
      throw new Error(`failed for ${KEYS.jira.email} ${KEYS.jira.apiToken}`);
    return Response.json({ accountId: "1", displayName: "Test Reviewer" });
  };
}

async function everyTable(): Promise<string> {
  const tables = await db.execute(
    sql`select format('%I.%I', schemaname, tablename) as name from pg_tables
        where schemaname not in ('pg_catalog', 'information_schema')`,
  );
  expect(tables.length).toBeGreaterThan(10);
  const rows = await Promise.all(
    tables.map(({ name }) =>
      db.execute(sql.raw(`select t::text as row from ${String(name)} t`)),
    ),
  );
  return JSON.stringify(rows);
}

it("keeps entered keys out of the database, the log, the answers and child processes", async () => {
  const { saveKeys } = await import("@/app/welcome/actions");
  const { removeKeys } = await import("@/app/setup/connections/key-actions");
  const answers: unknown[] = [];

  /** Runs `work` with a shell that answers `result`. */
  async function run(
    work: () => Promise<Partial<SaveKeysResult>>,
    result: unknown,
  ): Promise<Partial<SaveKeysResult>> {
    const before = shell.sent.length;
    const working = work();
    if (result !== NOT_ASKED) {
      await vi.waitFor(() => expect(shell.sent).toHaveLength(before + 1));
      shell.reply(shell.sent[before], result);
    }
    const given = await working;
    expect(shell.sent).toHaveLength(before + (result === NOT_ASKED ? 0 : 1));
    answers.push(given);
    return given;
  }
  const save = (service: keyof typeof KEYS, result: unknown = { ok: true }) =>
    run(() => saveKeys({ service, fields: KEYS[service] }), result);

  for (const service of ["github", "jira", "zephyr"] as const)
    expect(await save(service)).toMatchObject({ ok: true });
  // The keys really went where they belong.
  for (const secret of SECRETS)
    expect(JSON.stringify(shell.sent)).toContain(secret);

  // Failures are where a value could slip into a message.
  expect(await save("jira", NOT_ASKED)).toMatchObject({ ok: false });
  expect(await save("github", "unreadable")).toMatchObject({ ok: false });
  expect(
    await run(
      () => saveKeys({ service: "jira", fields: KEYS.github }),
      NOT_ASKED,
    ),
  ).toHaveProperty("errors");
  const fetching = await startFetch("manual");
  if (fetching.status !== "started") throw new Error("not started");
  expect((await runFetch(fetching.runId)).status).toBe("failed");
  const running = childEnv();
  expect(
    await run(() => removeKeys("github"), {
      ok: false,
      reason: "write_failed",
    }),
  ).toMatchObject({ ok: false });

  expect(logged.length).toBeGreaterThan(0);
  const places = {
    database: await everyTable(),
    log: logged.join("\n"),
    answers: JSON.stringify(answers),
    "child process": JSON.stringify(running),
  };
  for (const [place, text] of Object.entries(places))
    for (const secret of SECRETS) expect(text, place).not.toContain(secret);
});
