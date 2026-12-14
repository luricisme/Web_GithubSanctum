"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { effectiveRules, type EffectiveRules } from "@/lib/rules/effective";
import { MAX_FILE_BYTES } from "@/lib/rules/limits";
import { parseRuleSetFile, type Problem } from "@/lib/rules/markdown";
import {
  repoFullNameSchema,
  ruleInputSchema,
  ruleSetNameSchema,
} from "@/lib/rules/schema";
import { logSafe } from "@/server/log";
import {
  addStarter,
  importRuleSet,
  suggestedName,
  createRuleSet as storeCreate,
  deleteRule as storeDeleteRule,
  deleteRuleSet as storeDelete,
  duplicateRuleSet as storeDuplicate,
  renameRuleSet as storeRename,
  saveRule as storeSaveRule,
  setEnabled,
  setScope,
  type StoreFailure,
} from "@/server/rules/store";
import { loadRuleSetViews } from "@/server/rules/page";

// Server actions of the Rule sets section (contracts/setup-actions.md). Every action parses its
// input with Zod, answers in plain words and never returns or logs an exception object. Next's
// built-in Origin/Host check guards every call.

export type RuleActionResult =
  | { ok: true; id?: number; message?: string }
  | {
      ok: false;
      message: string;
      code?: StoreFailure["code"];
      errors?: Record<string, string>;
    };

const FAILED: RuleActionResult = {
  ok: false,
  message:
    "That could not be saved. Check that the local database is running, then try again.",
};
const INVALID: RuleActionResult = {
  ok: false,
  message: "That value is not valid.",
};

const id = z.number().int().positive();
const version = z.number().int().positive();

function refresh() {
  revalidatePath("/setup", "layout");
}

async function guarded(
  name: string,
  work: () => Promise<RuleActionResult>,
): Promise<RuleActionResult> {
  try {
    const result = await work();
    if (result.ok) refresh();
    return result;
  } catch (error) {
    logSafe(`rule set action ${name} failed`, error);
    return FAILED;
  }
}

const fromStore = (
  result: { ok: true; id?: number } | StoreFailure,
): RuleActionResult =>
  result.ok
    ? { ok: true, id: result.id }
    : { ok: false, message: result.message, code: result.code };

export async function createRuleSet(input: unknown): Promise<RuleActionResult> {
  const parsed = z.object({ name: z.string().max(500) }).safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("createRuleSet", async () =>
    fromStore(await storeCreate(parsed.data.name)),
  );
}

export async function renameRuleSet(input: unknown): Promise<RuleActionResult> {
  const parsed = z
    .object({ id, version, name: z.string().max(500) })
    .safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("renameRuleSet", async () =>
    fromStore(
      await storeRename(parsed.data.id, parsed.data.version, parsed.data.name),
    ),
  );
}

export async function setRuleSetEnabled(
  input: unknown,
): Promise<RuleActionResult> {
  const parsed = z
    .object({ id, version, enabled: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("setRuleSetEnabled", async () =>
    fromStore(
      await setEnabled(
        parsed.data.id,
        parsed.data.version,
        parsed.data.enabled,
      ),
    ),
  );
}

export async function duplicateRuleSet(
  input: unknown,
): Promise<RuleActionResult> {
  const parsed = z.object({ id }).safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("duplicateRuleSet", async () =>
    fromStore(await storeDuplicate(parsed.data.id)),
  );
}

export async function deleteRuleSet(input: unknown): Promise<RuleActionResult> {
  const parsed = z.object({ id }).safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("deleteRuleSet", async () =>
    fromStore(await storeDelete(parsed.data.id)),
  );
}

const ruleInput = z.object({
  ruleSetId: id,
  ruleId: id.optional(),
  version: version.optional(),
  title: z.string().max(1000),
  severity: z.string().max(40),
  rationale: z.string().max(10_000),
  fileScope: z.array(z.string().max(1000)).max(100),
  goodExample: z.string().max(10_000),
  badExample: z.string().max(10_000),
});

export async function saveRule(input: unknown): Promise<RuleActionResult> {
  const outer = ruleInput.safeParse(input);
  if (!outer.success) return INVALID;
  const { ruleSetId, ruleId, version: ruleVersion, ...fields } = outer.data;
  const parsed = ruleInputSchema.safeParse(fields);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "title");
      errors[field] ??= issue.message;
    }
    return {
      ok: false,
      message: "Fix the marked fields and save again.",
      errors,
    };
  }
  const edit =
    ruleId !== undefined && ruleVersion !== undefined
      ? { ruleId, version: ruleVersion }
      : undefined;
  return guarded("saveRule", async () =>
    fromStore(await storeSaveRule(ruleSetId, parsed.data, edit)),
  );
}

export async function deleteRule(input: unknown): Promise<RuleActionResult> {
  const parsed = z.object({ id }).safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("deleteRule", async () =>
    fromStore(await storeDeleteRule(parsed.data.id)),
  );
}

export async function setRuleSetScope(
  input: unknown,
): Promise<RuleActionResult> {
  const parsed = z
    .object({
      id,
      version,
      scope: z.enum(["all", "selected"]),
      repos: z.array(z.string().max(300)).max(1000).default([]),
    })
    .safeParse(input);
  if (!parsed.success) return INVALID;
  const { id: setId, version: setVersion, scope, repos } = parsed.data;
  return guarded("setRuleSetScope", async () =>
    fromStore(await setScope(setId, setVersion, scope, repos)),
  );
}

export type PreviewResult =
  | { ok: true; repo: string; rules: EffectiveRules }
  | { ok: false; message: string };

/** The rules a run on a PR in `repo` would use. Reads only; nothing is stored. */
export async function previewEffectiveRules(
  input: unknown,
): Promise<PreviewResult> {
  const parsed = z.object({ repo: repoFullNameSchema }).safeParse(input);
  if (!parsed.success)
    return { ok: false, message: "Use the form owner/name." };
  try {
    return {
      ok: true,
      repo: parsed.data.repo,
      rules: effectiveRules(await loadRuleSetViews(), parsed.data.repo),
    };
  } catch (error) {
    logSafe("previewEffectiveRules failed", error);
    return {
      ok: false,
      message:
        "The rules could not be read. Check that the local database is running.",
    };
  }
}

export async function addStarterSet(input: unknown): Promise<RuleActionResult> {
  const parsed = z.object({ key: z.string().max(60) }).safeParse(input);
  if (!parsed.success) return INVALID;
  return guarded("addStarterSet", async () =>
    fromStore(await addStarter(parsed.data.key)),
  );
}

export type FilePreview =
  | {
      ok: true;
      name: string;
      ruleCount: number;
      warnings: string[];
      suggestedName: string;
    }
  | { ok: false; problems: Problem[] };

const fileText = z.string().max(MAX_FILE_BYTES * 2);

/** Reads and checks a rule set file. Nothing is stored. */
export async function previewRuleSetFile(input: unknown): Promise<FilePreview> {
  const parsed = z.object({ text: fileText }).safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      problems: [{ where: "file", message: "The file is too large." }],
    };
  const file = parseRuleSetFile(parsed.data.text);
  if (!file.ok) return file;
  try {
    return {
      ok: true,
      name: file.name,
      ruleCount: file.rules.length,
      warnings: file.warnings,
      suggestedName: await suggestedName(file.name),
    };
  } catch (error) {
    logSafe("previewRuleSetFile failed", error);
    return {
      ok: false,
      problems: [
        {
          where: "database",
          message:
            "The local database is not running, so the file could not be checked.",
        },
      ],
    };
  }
}

/** Parses the file again on the server and creates the set, or nothing. */
export async function importRuleSetFile(
  input: unknown,
): Promise<RuleActionResult> {
  const parsed = z
    .object({ text: fileText, name: z.string().max(500) })
    .safeParse(input);
  if (!parsed.success) return INVALID;
  const file = parseRuleSetFile(parsed.data.text);
  if (!file.ok)
    return {
      ok: false,
      message: file.problems.map((p) => `${p.where}: ${p.message}`).join(" "),
    };
  const name = ruleSetNameSchema.safeParse(parsed.data.name);
  if (!name.success)
    return { ok: false, message: name.error.issues[0].message };
  return guarded("importRuleSetFile", async () =>
    fromStore(await importRuleSet(name.data, file.rules)),
  );
}
