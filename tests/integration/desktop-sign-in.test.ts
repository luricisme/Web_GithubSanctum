import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { registerSignIn } from "@/server/desktop";
import type { CommandResult, ToolRunner } from "@/server/exec";
import { updateSettings } from "@/server/settings/store";
import { installBridge, removeBridge } from "../support/desktop-bridge";

// The desktop app gives Windows the stored sign-in choice, also when the settings came with a database
// from before this installation (feature 014, T057).

const db = getDb();
const COMMAND = '"C:\\Apps\\GithubSanctum.exe"';

/** A stand-in for reg.exe with one value. */
function registry(value: string | null = null) {
  let writes = 0;
  const runner: ToolRunner = {
    async run(_file, args): Promise<CommandResult> {
      if (args[0] === "add") {
        writes += 1;
        value = args[args.indexOf("/d") + 1];
      }
      return {
        ok: value !== null,
        exitCode: value === null ? 1 : 0,
        stdout: value === null ? "" : `    GithubSanctum    REG_SZ    ${value}`,
        stderr: "",
        timedOut: false,
      };
    },
  };
  return {
    deps: { runner, supported: true },
    value: () => value,
    writes: () => writes,
  };
}

const clear = () => db.execute(sql`delete from settings`);
beforeEach(async () => {
  installBridge({ exePath: "C:\\Apps\\GithubSanctum.exe" });
  await clear();
});
afterEach(removeBridge);
afterAll(async () => {
  await clear();
  await db.$client.end();
});

it("registers the default once, not at every start", async () => {
  const reg = registry();
  await registerSignIn(reg.deps);
  await registerSignIn(reg.deps);
  expect(reg.value()).toBe(`${COMMAND} --background`);
  expect(reg.writes()).toBe(1);
});

it("follows settings that are already there, and takes over from the web version", async () => {
  await updateSettings({ autostart: true, openBrowser: true });
  const reg = registry("powershell.exe -File start-background.ps1");
  await registerSignIn(reg.deps);
  expect(reg.value()).toBe(COMMAND);
});

it("registers nothing when the user has turned it off", async () => {
  await updateSettings({ autostart: false });
  const reg = registry();
  await registerSignIn(reg.deps);
  expect(reg.value()).toBeNull();
});
