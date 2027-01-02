import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ruleInputSchema } from "@/lib/rules/schema";
import { getDb } from "@/server/db/client";
import {
  addStarter,
  createRuleSet,
  importRuleSet,
  suggestedName,
  createRuleSetWithRules,
  deleteRule,
  deleteRuleSet,
  duplicateRuleSet,
  getRuleSet,
  listRuleSets,
  renameRuleSet,
  saveRule,
  setEnabled,
  setScope,
} from "@/server/rules/store";

const db = getDb();
const rule = (title: string, extra: object = {}) =>
  ruleInputSchema.parse({ title, severity: "major", ...extra });

beforeEach(async () => {
  await db.execute(sql`delete from rule_sets`);
  await db.execute(sql`delete from known_repositories`);
});
afterAll(async () => {
  await db.execute(sql`delete from rule_sets`);
  await db.$client.end();
});

async function made(name = "A") {
  const result = await createRuleSet(name);
  if (!result.ok) throw new Error(result.message);
  return result.id;
}

describe("rule sets", () => {
  it("creates an enabled set for all repositories with no rules", async () => {
    const id = await made("Mine");
    expect(await getRuleSet(id)).toMatchObject({
      name: "Mine",
      enabled: true,
      scope: "all",
      repos: [],
      rules: [],
      version: 1,
    });
  });

  it("refuses a taken name ignoring case, on create and on rename", async () => {
    await made("Alpha");
    expect(await createRuleSet("alpha")).toMatchObject({
      ok: false,
      code: "taken",
    });
    const id = await made("Beta");
    const set = (await getRuleSet(id))!;
    expect(await renameRuleSet(id, set.version, "ALPHA")).toMatchObject({
      ok: false,
      code: "taken",
    });
    expect(await renameRuleSet(id, set.version, "Gamma")).toEqual({ ok: true });
    expect((await getRuleSet(id))!.name).toBe("Gamma");
  });

  it("enables and disables", async () => {
    const id = await made();
    const v1 = (await getRuleSet(id))!.version;
    await setEnabled(id, v1, false);
    expect((await getRuleSet(id))!.enabled).toBe(false);
  });

  it("refuses a stale version and an unknown id", async () => {
    const id = await made();
    const v1 = (await getRuleSet(id))!.version;
    expect(await setEnabled(id, v1, false)).toEqual({ ok: true });
    expect(await setEnabled(id, v1, true)).toMatchObject({
      ok: false,
      code: "changed",
    });
    expect(await setEnabled(999999, 1, true)).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("duplicates as an independent copy with a copy name", async () => {
    const id = await made("Base");
    await saveRule(id, rule("One", { fileScope: ["*.ts"] }));
    await saveRule(id, rule("Two"));
    const v = (await getRuleSet(id))!.version;
    await setEnabled(id, v, false);
    const first = await duplicateRuleSet(id);
    const second = await duplicateRuleSet(id);
    if (!first.ok || !second.ok) throw new Error("duplicate failed");
    const copy = (await getRuleSet(first.id))!;
    expect(copy.name).toBe("Base (copy)");
    expect(copy.enabled).toBe(false);
    expect(copy.version).toBe(1);
    expect(copy.rules.map((r) => r.title)).toEqual(["One", "Two"]);
    expect(copy.rules[0].fileScope).toEqual(["*.ts"]);
    expect((await getRuleSet(second.id))!.name).toBe("Base (copy 2)");
    await saveRule(first.id, rule("Three"));
    expect((await getRuleSet(id))!.rules).toHaveLength(2);
  });

  it("deletes with its rules", async () => {
    const id = await made();
    await saveRule(id, rule("One"));
    expect(await deleteRuleSet(id)).toEqual({ ok: true });
    expect(await getRuleSet(id)).toBeNull();
    expect(await db.execute(sql`select 1 from rules`)).toHaveLength(0);
    expect(await deleteRuleSet(id)).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("holds at most 50 rule sets", async () => {
    for (let i = 0; i < 50; i++) await made(`Set ${i}`);
    expect(await createRuleSet("One more")).toMatchObject({
      ok: false,
      code: "limit",
    });
    expect(await duplicateRuleSet((await listRuleSets())[0].id)).toMatchObject({
      ok: false,
      code: "limit",
    });
  });
});

describe("rules", () => {
  it("adds, edits (version checked) and deletes a rule", async () => {
    const id = await made();
    const added = await saveRule(id, rule("First"));
    if (!added.ok) throw new Error("add failed");
    let [stored] = (await getRuleSet(id))!.rules;
    expect(stored).toMatchObject({
      title: "First",
      severity: "major",
      version: 1,
    });
    const edited = await saveRule(id, rule("Renamed", { rationale: "why" }), {
      ruleId: added.id,
      version: 1,
    });
    expect(edited.ok).toBe(true);
    [stored] = (await getRuleSet(id))!.rules;
    expect(stored).toMatchObject({
      title: "Renamed",
      rationale: "why",
      version: 2,
    });
    expect(
      await saveRule(id, rule("Late"), { ruleId: added.id, version: 1 }),
    ).toMatchObject({ ok: false, code: "changed" });
    expect(await deleteRule(added.id)).toEqual({ ok: true });
    expect(await deleteRule(added.id)).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("holds at most 100 rules per set and keeps id order", async () => {
    const id = await made();
    for (let i = 0; i < 100; i++) await saveRule(id, rule(`R${i}`));
    expect(await saveRule(id, rule("extra"))).toMatchObject({
      ok: false,
      code: "limit",
    });
    const titles = (await getRuleSet(id))!.rules.map((r) => r.title);
    expect(titles[0]).toBe("R0");
    expect(titles[99]).toBe("R99");
  });

  it("refuses a rule for an unknown set", async () => {
    expect(await saveRule(999999, rule("x"))).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });
});

describe("scope", () => {
  it("needs 1 to 200 repositories for selected, clears them for all, ignores case duplicates", async () => {
    const id = await made();
    let v = (await getRuleSet(id))!.version;
    expect(await setScope(id, v, "selected", [])).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(await setScope(id, v, "selected", ["nope"])).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(
      await setScope(id, v, "selected", ["Acme/Web", "acme/web", "acme/api"]),
    ).toEqual({ ok: true });
    let set = (await getRuleSet(id))!;
    expect(set.scope).toBe("selected");
    expect(set.repos).toEqual(["acme/api", "acme/web"]);
    v = set.version;
    expect(await setScope(id, v, "all")).toEqual({ ok: true });
    set = (await getRuleSet(id))!;
    expect(set.scope).toBe("all");
    expect(set.repos).toEqual([]);
    const many = Array.from({ length: 201 }, (_, i) => `acme/r${i}`);
    expect(await setScope(id, set.version, "selected", many)).toMatchObject({
      ok: false,
      code: "limit",
    });
  });
});

describe("create with rules (starters and import)", () => {
  it("is all or nothing and makes the name unique", async () => {
    const first = await createRuleSetWithRules("Starter", [
      rule("a"),
      rule("b"),
    ]);
    const second = await createRuleSetWithRules("Starter", [rule("a")]);
    if (!first.ok || !second.ok) throw new Error("create failed");
    expect(first.name).toBe("Starter");
    expect(second.name).toBe("Starter (2)");
    expect((await getRuleSet(first.id))!.rules).toHaveLength(2);
    expect(await createRuleSetWithRules("", [])).toMatchObject({
      ok: false,
      code: "invalid",
    });
    const tooMany = Array.from({ length: 101 }, (_, i) => rule(`r${i}`));
    expect(await createRuleSetWithRules("Big", tooMany)).toMatchObject({
      ok: false,
      code: "limit",
    });
    expect((await listRuleSets()).map((s) => s.name)).toEqual([
      "Starter",
      "Starter (2)",
    ]);
  });
});

describe("starter sets", () => {
  it("adds a normal enabled set for all repositories, independent on a second add", async () => {
    const first = await addStarter("manual-test");
    const second = await addStarter("manual-test");
    if (!first.ok || !second.ok) throw new Error("add failed");
    const a = (await getRuleSet(first.id))!;
    expect(a).toMatchObject({
      name: "Katalon - Align manual with automation script",
      enabled: true,
      scope: "all",
      repos: [],
    });
    expect(a.rules.length).toBeGreaterThanOrEqual(5);
    expect((await getRuleSet(second.id))!.name).toBe(
      "Katalon - Align manual with automation script (2)",
    );

    await saveRule(first.id, rule("Mine"));
    await deleteRule(a.rules[0].id);
    expect((await getRuleSet(second.id))!.rules).toHaveLength(a.rules.length);
  });

  it("refuses an unknown key", async () => {
    expect(await addStarter("nope")).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });
});

describe("import", () => {
  it("creates the set under the confirmed name, enabled for all repositories, in file order", async () => {
    const created = await importRuleSet("From file", [
      rule("One"),
      rule("Two", { rationale: "x" }),
    ]);
    if (!created.ok) throw new Error(created.message);
    const set = (await getRuleSet(created.id))!;
    expect(set).toMatchObject({
      name: "From file",
      enabled: true,
      scope: "all",
    });
    expect(set.rules.map((r) => r.title)).toEqual(["One", "Two"]);
  });

  it("never overwrites: a taken name is refused and nothing is created; a suggestion is free", async () => {
    await made("Taken");
    expect(await importRuleSet("taken", [rule("a")])).toMatchObject({
      ok: false,
      code: "taken",
    });
    expect(await listRuleSets()).toHaveLength(1);
    expect(await suggestedName("Taken")).toBe("Taken (2)");
    expect(await suggestedName("Fresh")).toBe("Fresh");
  });
});
