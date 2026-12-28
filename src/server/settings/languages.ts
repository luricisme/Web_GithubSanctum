import { and, asc, sql } from "drizzle-orm";
import {
  languageSchema,
  otherLanguage,
  type DefaultsPage,
} from "@/lib/settings/defaults";
import { ownerSchema, repoNameSchema } from "@/lib/settings/schema";
import { getDb } from "@/server/db/client";
import { knownRepositories, repoLanguages } from "@/server/db/schema";
import { getSettings } from "./store";

// Feature 012: the draft language per repository. A missing row means the default language.

const same = (owner: string, name: string) =>
  and(
    sql`lower(${repoLanguages.owner}) = ${owner.toLowerCase()}`,
    sql`lower(${repoLanguages.name}) = ${name.toLowerCase()}`,
  );

export function listRepoLanguages() {
  return getDb()
    .select()
    .from(repoLanguages)
    .orderBy(asc(repoLanguages.owner), asc(repoLanguages.name));
}

/** Saves the override, or removes it with null. */
export async function setRepoLanguage(
  owner: string,
  name: string,
  language: string | null,
): Promise<void> {
  const o = ownerSchema.parse(owner);
  const n = repoNameSchema.parse(name);
  await getDb().transaction(async (tx) => {
    await tx.delete(repoLanguages).where(same(o, n));
    if (language !== null)
      await tx.insert(repoLanguages).values({
        owner: o,
        name: n,
        language: languageSchema.parse(language),
      });
  });
}

/** The language to ask the AI for on this repository; undefined for English. */
export async function draftLanguageFor(
  owner: string,
  name: string,
): Promise<string | undefined> {
  const [row] = await getDb()
    .select({ language: repoLanguages.language })
    .from(repoLanguages)
    .where(same(owner, name))
    .limit(1);
  return otherLanguage(
    row?.language ?? (await getSettings()).settings.draftLanguage,
  );
}

export async function loadDefaultsPage(): Promise<DefaultsPage> {
  const [{ settings }, overrides, known] = await Promise.all([
    getSettings(),
    listRepoLanguages(),
    getDb()
      .select({ owner: knownRepositories.owner, name: knownRepositories.name })
      .from(knownRepositories)
      .orderBy(asc(knownRepositories.owner), asc(knownRepositories.name)),
  ]);
  return {
    verdict: settings.defaultVerdict,
    language: settings.draftLanguage,
    overrides,
    repositories: known.map((r) => `${r.owner}/${r.name}`),
  };
}
