import { and, asc, eq, sql } from "drizzle-orm";
import {
  MAX_NAME,
  MAX_REPOS,
  MAX_RULES_PER_SET,
  MAX_RULE_SETS,
} from "@/lib/rules/limits";
import {
  repoFullNameSchema,
  ruleSetNameSchema,
  type RuleInput,
  type RuleSetView,
  type RuleView,
} from "@/lib/rules/schema";
import { ruleInputSchema } from "@/lib/rules/schema";
import { starterByKey } from "@/lib/rules/starters";
import { getDb } from "@/server/db/client";
import { ruleSetRepos, ruleSets, rules } from "@/server/db/schema";

// Personal rule sets and their rules (specs/006-setup-rules-models/data-model.md). Every update
// names the version it read; no row updated means "changed somewhere else". Nothing here touches
// GitHub or git.

export type StoreFailure = {
  ok: false;
  code: "taken" | "limit" | "changed" | "not_found" | "invalid";
  message: string;
};
export type StoreResult<T = Record<never, never>> =
  ({ ok: true } & T) | StoreFailure;

const failure = (
  code: StoreFailure["code"],
  message: string,
): StoreFailure => ({ ok: false, code, message });

const TAKEN = failure(
  "taken",
  "That name is already used by another rule set.",
);
const CHANGED = failure(
  "changed",
  "This changed somewhere else. Reload to see the latest.",
);
const GONE = failure("not_found", "That rule set no longer exists.");

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function isUniqueViolation(error: unknown): boolean {
  const code = error as { code?: string; cause?: { code?: string } } | null;
  return code?.code === "23505" || code?.cause?.code === "23505";
}

const toRuleView = (row: typeof rules.$inferSelect): RuleView => ({
  id: row.id,
  title: row.title,
  severity: row.severity as RuleView["severity"],
  rationale: row.rationale,
  fileScope: row.fileScope,
  goodExample: row.goodExample,
  badExample: row.badExample,
  version: row.version,
});

async function load(db: Db | Tx, where?: ReturnType<typeof eq>) {
  const sets = await db
    .select()
    .from(ruleSets)
    .where(where)
    .orderBy(asc(ruleSets.id));
  if (sets.length === 0) return [] as RuleSetView[];
  const [repoRows, ruleRows] = await Promise.all([
    db
      .select()
      .from(ruleSetRepos)
      .orderBy(asc(ruleSetRepos.owner), asc(ruleSetRepos.name)),
    db.select().from(rules).orderBy(asc(rules.id)),
  ]);
  return sets.map((set) => ({
    id: set.id,
    name: set.name,
    enabled: set.enabled,
    scope: set.scope as RuleSetView["scope"],
    version: set.version,
    repos: repoRows
      .filter((row) => row.ruleSetId === set.id)
      .map((row) => `${row.owner}/${row.name}`),
    rules: ruleRows.filter((row) => row.ruleSetId === set.id).map(toRuleView),
  }));
}

export const listRuleSets = () => load(getDb());

export async function getRuleSet(id: number): Promise<RuleSetView | null> {
  const [set] = await load(getDb(), eq(ruleSets.id, id));
  return set ?? null;
}

async function countSets(tx: Tx) {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(ruleSets);
  return row.n;
}

const clip = (base: string, suffix: string) =>
  `${base.slice(0, MAX_NAME - suffix.length)}${suffix}`;

/** The first free name from `candidate(n)`, n = 1, 2, 3 ... (compared ignoring case). */
async function freeName(tx: Db | Tx, candidate: (n: number) => string) {
  const rows = await tx.select({ name: ruleSets.name }).from(ruleSets);
  const used = new Set(rows.map((row) => row.name.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = candidate(n);
    if (!used.has(name.toLowerCase())) return name;
  }
}

/** `Name`, else `Name (2)`, `Name (3)` ... */
export const suggestName = (tx: Db | Tx, base: string) =>
  freeName(tx, (n) => (n === 1 ? base : clip(base, ` (${n})`)));

export async function createRuleSet(
  name: string,
): Promise<StoreResult<{ id: number }>> {
  const parsed = ruleSetNameSchema.safeParse(name);
  if (!parsed.success)
    return failure("invalid", parsed.error.issues[0].message);
  try {
    return await getDb().transaction(async (tx) => {
      if ((await countSets(tx)) >= MAX_RULE_SETS)
        return failure(
          "limit",
          `You can keep at most ${MAX_RULE_SETS} rule sets.`,
        );
      const [row] = await tx
        .insert(ruleSets)
        .values({ name: parsed.data })
        .returning({ id: ruleSets.id });
      return { ok: true as const, id: row.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN;
    throw error;
  }
}

/** A set with its rules in one transaction (import and starter sets); the name is made unique. */
export async function createRuleSetWithRules(
  name: string,
  inputs: RuleInput[],
  options: { uniqueName?: boolean } = {},
): Promise<StoreResult<{ id: number; name: string }>> {
  const parsed = ruleSetNameSchema.safeParse(name);
  if (!parsed.success)
    return failure("invalid", parsed.error.issues[0].message);
  if (inputs.length > MAX_RULES_PER_SET)
    return failure(
      "limit",
      `A rule set holds at most ${MAX_RULES_PER_SET} rules.`,
    );
  try {
    return await getDb().transaction(async (tx) => {
      if ((await countSets(tx)) >= MAX_RULE_SETS)
        return failure(
          "limit",
          `You can keep at most ${MAX_RULE_SETS} rule sets.`,
        );
      // A starter gets a free name; an import keeps the name the user confirmed, or is refused.
      const unique =
        options.uniqueName === false
          ? parsed.data
          : await suggestName(tx, parsed.data);
      const [row] = await tx
        .insert(ruleSets)
        .values({ name: unique })
        .returning({ id: ruleSets.id });
      if (inputs.length > 0)
        await tx
          .insert(rules)
          .values(inputs.map((input) => ({ ruleSetId: row.id, ...input })));
      return { ok: true as const, id: row.id, name: unique };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN;
    throw error;
  }
}

async function bump(
  tx: Db | Tx,
  id: number,
  version: number,
  patch: Partial<typeof ruleSets.$inferInsert>,
): Promise<boolean> {
  const updated = await tx
    .update(ruleSets)
    .set({
      ...patch,
      version: sql`${ruleSets.version} + 1`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(ruleSets.id, id), eq(ruleSets.version, version)))
    .returning({ id: ruleSets.id });
  return updated.length === 1;
}

/** Why a version-checked update touched nothing: the set is gone, or it moved on. */
async function missReason(id: number): Promise<StoreFailure> {
  const [row] = await getDb()
    .select({ id: ruleSets.id })
    .from(ruleSets)
    .where(eq(ruleSets.id, id));
  return row ? CHANGED : GONE;
}

export async function renameRuleSet(
  id: number,
  version: number,
  name: string,
): Promise<StoreResult> {
  const parsed = ruleSetNameSchema.safeParse(name);
  if (!parsed.success)
    return failure("invalid", parsed.error.issues[0].message);
  try {
    return (await bump(getDb(), id, version, { name: parsed.data }))
      ? { ok: true }
      : await missReason(id);
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN;
    throw error;
  }
}

export async function setEnabled(
  id: number,
  version: number,
  enabled: boolean,
): Promise<StoreResult> {
  return (await bump(getDb(), id, version, { enabled }))
    ? { ok: true }
    : await missReason(id);
}

/** `all`, or `selected` with 1 to 200 repositories (rule P1). */
export async function setScope(
  id: number,
  version: number,
  scope: "all" | "selected",
  repos: string[] = [],
): Promise<StoreResult> {
  const unique = new Map<string, { owner: string; name: string }>();
  if (scope === "selected") {
    for (const entry of repos) {
      const parsed = repoFullNameSchema.safeParse(entry);
      if (!parsed.success)
        return failure(
          "invalid",
          `${entry}: ${parsed.error.issues[0].message}`,
        );
      const [owner, name] = parsed.data.split("/");
      unique.set(parsed.data, { owner, name });
    }
    if (unique.size === 0)
      return failure("invalid", "Choose at least one repository.");
    if (unique.size > MAX_REPOS)
      return failure(
        "limit",
        `At most ${MAX_REPOS} repositories per rule set.`,
      );
  }
  return getDb().transaction(async (tx) => {
    if (!(await bump(tx, id, version, { scope }))) return missReason(id);
    await tx.delete(ruleSetRepos).where(eq(ruleSetRepos.ruleSetId, id));
    if (unique.size > 0)
      await tx
        .insert(ruleSetRepos)
        .values(
          [...unique.values()].map((repo) => ({ ruleSetId: id, ...repo })),
        );
    return { ok: true as const };
  });
}

export async function duplicateRuleSet(
  id: number,
): Promise<StoreResult<{ id: number }>> {
  return getDb().transaction(async (tx) => {
    const [source] = await load(tx, eq(ruleSets.id, id));
    if (!source) return GONE;
    if ((await countSets(tx)) >= MAX_RULE_SETS)
      return failure(
        "limit",
        `You can keep at most ${MAX_RULE_SETS} rule sets.`,
      );
    const name = await freeName(tx, (n) =>
      clip(source.name, n === 1 ? " (copy)" : ` (copy ${n})`),
    );
    const [row] = await tx
      .insert(ruleSets)
      .values({ name, enabled: source.enabled, scope: source.scope })
      .returning({ id: ruleSets.id });
    if (source.repos.length > 0)
      await tx.insert(ruleSetRepos).values(
        source.repos.map((full) => {
          const [owner, repo] = full.split("/");
          return { ruleSetId: row.id, owner, name: repo };
        }),
      );
    if (source.rules.length > 0)
      await tx.insert(rules).values(
        source.rules.map((rule) => ({
          ruleSetId: row.id,
          title: rule.title,
          severity: rule.severity,
          rationale: rule.rationale,
          fileScope: rule.fileScope,
          goodExample: rule.goodExample,
          badExample: rule.badExample,
        })),
      );
    return { ok: true as const, id: row.id };
  });
}

export async function deleteRuleSet(id: number): Promise<StoreResult> {
  const deleted = await getDb()
    .delete(ruleSets)
    .where(eq(ruleSets.id, id))
    .returning({ id: ruleSets.id });
  return deleted.length === 1 ? { ok: true } : GONE;
}

/** A new rule (no `ruleId`) or an edit of one rule at the version the caller read. */
export async function saveRule(
  ruleSetId: number,
  input: RuleInput,
  edit?: { ruleId: number; version: number },
): Promise<StoreResult<{ id: number }>> {
  return getDb().transaction(async (tx) => {
    const [set] = await tx
      .select({ id: ruleSets.id })
      .from(ruleSets)
      .where(eq(ruleSets.id, ruleSetId));
    if (!set) return GONE;
    if (!edit) {
      const [count] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(rules)
        .where(eq(rules.ruleSetId, ruleSetId));
      if (count.n >= MAX_RULES_PER_SET)
        return failure(
          "limit",
          `A rule set holds at most ${MAX_RULES_PER_SET} rules.`,
        );
      const [row] = await tx
        .insert(rules)
        .values({ ruleSetId, ...input })
        .returning({ id: rules.id });
      return { ok: true as const, id: row.id };
    }
    const updated = await tx
      .update(rules)
      .set({
        ...input,
        version: sql`${rules.version} + 1`,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(rules.id, edit.ruleId),
          eq(rules.ruleSetId, ruleSetId),
          eq(rules.version, edit.version),
        ),
      )
      .returning({ id: rules.id });
    if (updated.length === 1) return { ok: true as const, id: updated[0].id };
    const [exists] = await tx
      .select({ id: rules.id })
      .from(rules)
      .where(and(eq(rules.id, edit.ruleId), eq(rules.ruleSetId, ruleSetId)));
    return exists
      ? CHANGED
      : failure("not_found", "That rule no longer exists.");
  });
}

export async function deleteRule(ruleId: number): Promise<StoreResult> {
  const deleted = await getDb()
    .delete(rules)
    .where(eq(rules.id, ruleId))
    .returning({ id: rules.id });
  return deleted.length === 1
    ? { ok: true }
    : failure("not_found", "That rule no longer exists.");
}

/** A normal, independent rule set made from a starter (enabled, all repositories). */
export async function addStarter(
  key: string,
): Promise<StoreResult<{ id: number; name: string }>> {
  const starter = starterByKey(key);
  if (!starter) return failure("not_found", "That starter set does not exist.");
  return createRuleSetWithRules(
    starter.name,
    starter.rules.map((rule) => ruleInputSchema.parse(rule)),
  );
}

/** The name an import would get: the file's name, else `Name (2)`, `Name (3)` ... */
export const suggestedName = (base: string) => suggestName(getDb(), base);

/** Creates the set of a validated file under the name the user confirmed; a taken name is refused. */
export const importRuleSet = (name: string, inputs: RuleInput[]) =>
  createRuleSetWithRules(name, inputs, { uniqueName: false });
