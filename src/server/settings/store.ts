import { and, eq, sql } from "drizzle-orm";
import {
  diffLayoutSchema,
  ownerSchema,
  repoNameSchema,
  ruleKindSchema,
  scopeModeSchema,
  fetchTimeSchema,
  reposFolderSchema,
  type DiffLayout,
  type RuleKind,
  type ScopeMode,
} from "@/lib/settings/schema";
import { languageSchema, verdictSchema } from "@/lib/settings/defaults";
import type { Verdict } from "@/lib/review/limits";
import type { ScopeRule } from "@/lib/settings/scope";
import type { RuleChange } from "@/lib/settings/repositories";
import { getDb } from "@/server/db/client";
import { scopeRules, settings } from "@/server/db/schema";
import { z } from "zod";

type SettingsRow = typeof settings.$inferSelect;
export type Settings = Omit<
  SettingsRow,
  "repoScope" | "diffLayout" | "defaultVerdict"
> & {
  repoScope: ScopeMode;
  diffLayout: DiffLayout;
  defaultVerdict: Verdict;
};

// The columns are plain text with check constraints, so each value is always one of the known ones.
const typed = (row: SettingsRow): Settings => ({
  ...row,
  repoScope: scopeModeSchema.parse(row.repoScope),
  diffLayout: diffLayoutSchema.parse(row.diffLayout),
  defaultVerdict: verdictSchema.parse(row.defaultVerdict),
});

const patchSchema = z
  .object({
    repoScope: scopeModeSchema,
    keepReviewed: z.boolean(),
    reposFolder: reposFolderSchema.nullable(),
    fetchTime: fetchTimeSchema,
    autostart: z.boolean(),
    openBrowser: z.boolean(),
    notifications: z.boolean(),
    diffLayout: diffLayoutSchema,
    alsoResolveDefault: z.boolean(),
    defaultVerdict: verdictSchema,
    draftLanguage: languageSchema,
  })
  .partial();

export type SettingsPatch = z.infer<typeof patchSchema>;

/**
 * The single settings row. It is inserted with defaults the first time it is asked for, and
 * `created` says so, which is the "first run" signal that applies the default sign-in start.
 */
export async function getSettings(): Promise<{
  settings: Settings;
  created: boolean;
}> {
  const db = getDb();
  const inserted = await db
    .insert(settings)
    .values({ id: 1 })
    .onConflictDoNothing()
    .returning();
  if (inserted[0]) return { settings: typed(inserted[0]), created: true };
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  return { settings: typed(row), created: false };
}

export async function updateSettings(patch: SettingsPatch): Promise<Settings> {
  const values = patchSchema.parse(patch);
  // Without start at sign-in there is nothing to open a browser from.
  if (values.autostart === false) values.openBrowser = false;
  await getSettings();
  const [row] = await getDb()
    .update(settings)
    .set({ ...values, updatedAt: sql`now()` })
    .where(eq(settings.id, 1))
    .returning();
  return typed(row);
}

export async function listRules(): Promise<ScopeRule[]> {
  const rows = await getDb()
    .select({
      kind: scopeRules.kind,
      owner: scopeRules.owner,
      name: scopeRules.name,
    })
    .from(scopeRules)
    .orderBy(scopeRules.owner, scopeRules.name);
  return rows.map((row) => ({ ...row, kind: row.kind as RuleKind }));
}

/** Inserts (on) or deletes (off) one hidden or selected rule. An empty name is a whole owner. */
export async function setRule(
  kind: RuleKind,
  owner: string,
  name: string,
  on: boolean,
): Promise<void> {
  const k = ruleKindSchema.parse(kind);
  const o = ownerSchema.parse(owner);
  const n = name === "" ? "" : repoNameSchema.parse(name);
  const db = getDb();
  if (on) {
    await db
      .insert(scopeRules)
      .values({ kind: k, owner: o, name: n })
      .onConflictDoNothing();
  } else {
    await db
      .delete(scopeRules)
      .where(
        and(
          eq(scopeRules.kind, k),
          eq(scopeRules.owner, o),
          eq(scopeRules.name, n),
        ),
      );
  }
}

/** Applies the rule changes one picker switch causes, all or nothing. */
export async function applyRuleChange(change: RuleChange): Promise<void> {
  await getDb().transaction(async (tx) => {
    for (const rule of change.remove) {
      await tx
        .delete(scopeRules)
        .where(
          and(
            eq(scopeRules.kind, ruleKindSchema.parse(rule.kind)),
            eq(scopeRules.owner, ownerSchema.parse(rule.owner)),
            eq(
              scopeRules.name,
              rule.name === "" ? "" : repoNameSchema.parse(rule.name),
            ),
          ),
        );
    }
    for (const rule of change.add) {
      await tx
        .insert(scopeRules)
        .values({
          kind: ruleKindSchema.parse(rule.kind),
          owner: ownerSchema.parse(rule.owner),
          name: rule.name === "" ? "" : repoNameSchema.parse(rule.name),
        })
        .onConflictDoNothing();
    }
  });
}
