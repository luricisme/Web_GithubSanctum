import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { applyDefaultAutostart, RUN_KEY } from "@/server/background/autostart";
import { createBackgroundLock } from "@/server/background/lock";
import { createScheduler } from "@/server/background/scheduler";
import { getDb } from "@/server/db/client";
import type { CommandResult, ToolRunner } from "@/server/exec";
import type { FetchDeps } from "@/server/inbox/fetch-run";
import { getSettings, updateSettings } from "@/server/settings/store";

// The default sign-in start (spec US4): applied once, by whichever start first creates the
// settings row, never again, and never undone by a later start.

const db = getDb();

function recorder() {
  const calls: string[][] = [];
  let data: string | null = null;
  const runner: ToolRunner = {
    async run(file, args): Promise<CommandResult> {
      calls.push([file, ...args]);
      if (args[0] === "add") data = args[args.indexOf("/d") + 1];
      if (args[0] === "delete") data = null;
      const out = data ? `    GithubSanctum    REG_SZ    ${data}` : "";
      return {
        ok: args[0] !== "query" || data !== null,
        exitCode: 0,
        stdout: out,
        stderr: "",
        timedOut: false,
      };
    },
  };
  return { runner, adds: () => calls.filter((c) => c[1] === "add") };
}

// No token, so a heartbeat only does the start-up work.
const noFetch = (): FetchDeps =>
  ({ getClient: () => null, now: () => new Date() }) as unknown as FetchDeps;

beforeEach(async () => {
  await db.execute(sql`delete from settings`);
});

afterAll(async () => {
  await db.execute(sql`delete from settings`);
  await db.$client.end();
});

async function start(reg: ReturnType<typeof recorder>) {
  const scheduler = createScheduler({
    now: () => new Date(),
    lock: createBackgroundLock(),
    fetchDeps: noFetch,
    onFirstRun: () =>
      applyDefaultAutostart({
        runner: reg.runner,
        cwd: "C:\\Code\\Sanctum",
        supported: true,
      }),
  });
  await scheduler.beat();
  await scheduler.stop();
}

it("registers the default once, on the first start that creates the settings row", async () => {
  const reg = recorder();
  await start(reg);
  expect(reg.adds()).toHaveLength(1);
  expect(reg.adds()[0]).toContain(RUN_KEY);
  expect(reg.adds()[0].join(" ")).not.toContain("-OpenBrowser");

  await start(reg);
  expect(reg.adds()).toHaveLength(1);
});

it("does not register again after the user turned it off", async () => {
  const reg = recorder();
  await start(reg);
  await updateSettings({ autostart: false });
  await start(reg);
  expect(reg.adds()).toHaveLength(1);
  expect((await getSettings()).settings.autostart).toBe(false);
});

it("turning start at sign-in off also clears the open-in-browser choice", async () => {
  await updateSettings({ autostart: true, openBrowser: true });
  expect((await getSettings()).settings.openBrowser).toBe(true);
  await updateSettings({ autostart: false });
  const { settings } = await getSettings();
  expect(settings).toMatchObject({ autostart: false, openBrowser: false });
});
