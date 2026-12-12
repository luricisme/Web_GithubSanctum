import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import {
  applyRuleChange,
  getSettings,
  listRules,
  setRule,
  updateSettings,
} from "@/server/settings/store";

const db = getDb();

beforeEach(async () => {
  await db.execute(sql`delete from settings`);
  await db.execute(sql`delete from scope_rules`);
});

afterAll(async () => {
  await db.execute(sql`delete from settings`);
  await db.execute(sql`delete from scope_rules`);
  await db.$client.end();
});

it("creates the single row with the documented defaults and reports it once", async () => {
  const first = await getSettings();
  expect(first.created).toBe(true);
  expect(first.settings).toMatchObject({
    id: 1,
    repoScope: "all_except_hidden",
    keepReviewed: true,
    reposFolder: null,
    fetchTime: "06:00",
    autostart: true,
    openBrowser: false,
    notifications: true,
    diffLayout: "unified",
  });
  const second = await getSettings();
  expect(second.created).toBe(false);
  const count = await db.execute(sql`select count(*)::int as n from settings`);
  expect(count[0].n).toBe(1);
});

it("persists changes and validates them", async () => {
  await updateSettings({
    repoScope: "only_selected",
    fetchTime: "07:30",
    notifications: false,
    reposFolder: "C:\\Code\\repos",
  });
  const { settings } = await getSettings();
  expect(settings).toMatchObject({
    repoScope: "only_selected",
    fetchTime: "07:30",
    notifications: false,
    reposFolder: "C:\\Code\\repos",
  });
  await expect(updateSettings({ fetchTime: "25:00" })).rejects.toThrow();
  await expect(updateSettings({ reposFolder: "relative" })).rejects.toThrow();
  const after = await getSettings();
  expect(after.settings.fetchTime).toBe("07:30");
});

it("keeps rules unique, lower-case and independent per kind", async () => {
  await setRule("hidden", "Acme", "Web", true);
  await setRule("hidden", "acme", "web", true);
  await setRule("selected", "Acme", "", true);
  expect(await listRules()).toEqual([
    { kind: "selected", owner: "acme", name: "" },
    { kind: "hidden", owner: "acme", name: "web" },
  ]);
  await setRule("hidden", "acme", "web", false);
  expect(await listRules()).toEqual([
    { kind: "selected", owner: "acme", name: "" },
  ]);
});

it("keeps both rule kinds when the mode is switched", async () => {
  await setRule("hidden", "a", "", true);
  await setRule("selected", "b", "", true);
  await updateSettings({ repoScope: "only_selected" });
  await updateSettings({ repoScope: "all_except_hidden" });
  expect(await listRules()).toHaveLength(2);
});

it("rejects an invalid rule target", async () => {
  await expect(setRule("hidden", "bad owner", "", true)).rejects.toThrow();
  await expect(setRule("hidden", "ok", "bad name", true)).rejects.toThrow();
});

it("applies a rule change as one step: a rule that is already there is not added twice", async () => {
  await setRule("hidden", "acme", "", true);
  await applyRuleChange({
    remove: [{ kind: "hidden", owner: "acme", name: "" }],
    add: [
      { kind: "hidden", owner: "acme", name: "web" },
      { kind: "hidden", owner: "acme", name: "web" },
    ],
  });
  expect(await listRules()).toEqual([
    expect.objectContaining({ kind: "hidden", owner: "acme", name: "web" }),
  ]);
});

it("applies nothing when one rule of the change is invalid", async () => {
  await setRule("hidden", "acme", "web", true);
  await expect(
    applyRuleChange({
      remove: [{ kind: "hidden", owner: "acme", name: "web" }],
      add: [{ kind: "hidden", owner: "acme", name: "not a repo" }],
    }),
  ).rejects.toThrow();
  expect(await listRules()).toHaveLength(1);
});

it("stores the diff layout and refuses any other value", async () => {
  await getSettings();
  expect((await updateSettings({ diffLayout: "split" })).diffLayout).toBe(
    "split",
  );
  expect((await getSettings()).settings.diffLayout).toBe("split");
  await expect(
    updateSettings({ diffLayout: "wide" as unknown as "split" }),
  ).rejects.toThrow();
  expect((await getSettings()).settings.diffLayout).toBe("split");
});
