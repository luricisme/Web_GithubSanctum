import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import {
  readQuickCheck,
  readQuickChecks,
  resolveQuickCheck,
  setQuickCheck,
} from "@/server/settings/quick-check";
import { getSettings, updateSettings } from "@/server/settings/store";

const db = getDb();
const node = `"${process.execPath}"`;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(async () => {
  await db.execute(sql`delete from quick_check_commands`);
});
afterAll(async () => {
  await db.execute(sql`delete from quick_check_commands`);
  await db.execute(sql`update settings set also_resolve_default = false`);
  await db.$client.end();
});

it("saves, reads (case-insensitively), replaces and clears a command", async () => {
  expect(await setQuickCheck("Acme", "Web", `${node} -e "0"`)).toEqual({
    ok: true,
  });
  expect(await readQuickCheck("acme", "web")).toBe(`${node} -e "0"`);
  expect(await setQuickCheck("ACME", "WEB", `${node} --version`)).toEqual({
    ok: true,
  });
  expect(await readQuickCheck("acme", "web")).toBe(`${node} --version`);
  expect(Object.keys(await readQuickChecks())).toEqual(["acme/web"]);
  expect(await setQuickCheck("acme", "web", "  ")).toEqual({ ok: true });
  expect(await readQuickCheck("acme", "web")).toBeNull();
});

it("refuses shell syntax, a missing program and a script wrapper, and saves nothing", async () => {
  for (const text of [
    "npm test && npm run lint",
    "definitely-not-a-program-xyz --a",
    "C:\\tools\\run.cmd",
  ]) {
    const result = await setQuickCheck("acme", "web", text);
    expect(result.ok).toBe(false);
  }
  expect(await readQuickCheck("acme", "web")).toBeNull();
});

it("resolves an absolute program with its arguments", () => {
  const r = resolveQuickCheck(`${node} scripts/a.mjs "two words"`);
  expect(r).toEqual({
    ok: true,
    file: process.execPath,
    args: ["scripts/a.mjs", "two words"],
  });
});

it("keeps the also-resolve default off until I turn it on", async () => {
  expect((await getSettings()).settings.alsoResolveDefault).toBe(false);
  expect(
    (await updateSettings({ alsoResolveDefault: true })).alsoResolveDefault,
  ).toBe(true);
});
