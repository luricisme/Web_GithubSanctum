import { and, sql } from "drizzle-orm";
import { isAbsolute } from "node:path";
import { statSync } from "node:fs";
import { isScriptWrapper, parseQuickCheck } from "@/lib/resolve/command";
import { getDb } from "@/server/db/client";
import { quickCheckCommands } from "@/server/db/schema";
import { resolveExecutable } from "@/server/ai/process-tree";

// The quick check command per repository (feature 009, specs/009-resolve-comments-flow/research.md R8). Saved
// as one line; run as a program with arguments, never through a shell. A missing row means no quick check.

const same = (owner: string, name: string) =>
  and(
    sql`lower(${quickCheckCommands.owner}) = ${owner.toLowerCase()}`,
    sql`lower(${quickCheckCommands.name}) = ${name.toLowerCase()}`,
  );

export type ResolvedCommand =
  { ok: true; file: string; args: string[] } | { ok: false; error: string };

const WRAPPER_HINT =
  'On Windows only a program (.exe) can be started without a shell. Use node, powershell -NoProfile -Command "…", or the program\'s own .exe.';

/** The text as the program and arguments to start, or why it cannot be started. */
export function resolveQuickCheck(text: string): ResolvedCommand {
  const parsed = parseQuickCheck(text);
  if (!parsed.ok) return parsed;
  const [program, ...args] = parsed.argv;
  if (isAbsolute(program)) {
    if (isScriptWrapper(program))
      return {
        ok: false,
        error: `${program} is a script wrapper. ${WRAPPER_HINT}`,
      };
    try {
      if (!statSync(program).isFile())
        return { ok: false, error: `${program} is not a file.` };
    } catch {
      return { ok: false, error: `${program} was not found.` };
    }
    return { ok: true, file: program, args };
  }
  const found = resolveExecutable(program);
  if (found === null)
    return { ok: false, error: `${program} was not found on the PATH.` };
  if ("wrapperOnly" in found)
    return {
      ok: false,
      error: `${program} is only a script wrapper here. ${WRAPPER_HINT}`,
    };
  return { ok: true, file: found.path, args };
}

/** The saved command text of a repository, or null. */
export async function readQuickCheck(
  owner: string,
  name: string,
): Promise<string | null> {
  const rows = await getDb()
    .select({ command: quickCheckCommands.command })
    .from(quickCheckCommands)
    .where(same(owner, name))
    .limit(1);
  return rows[0]?.command ?? null;
}

/** `owner/name` in lower case to the saved text, for the Repositories page. */
export async function readQuickChecks(): Promise<Record<string, string>> {
  const rows = await getDb().select().from(quickCheckCommands);
  return Object.fromEntries(
    rows.map((r) => [`${r.owner}/${r.name}`.toLowerCase(), r.command]),
  );
}

/** Saves (or clears with null or empty text) after checking it can be started. */
export async function setQuickCheck(
  owner: string,
  name: string,
  text: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  const value = text?.trim() ?? "";
  if (value === "") {
    await db.delete(quickCheckCommands).where(same(owner, name));
    return { ok: true };
  }
  const resolved = resolveQuickCheck(value);
  if (!resolved.ok) return resolved;
  // The unique index is on lower(owner), lower(name): replace the row instead of an upsert on an expression.
  await db.transaction(async (tx) => {
    await tx.delete(quickCheckCommands).where(same(owner, name));
    await tx.insert(quickCheckCommands).values({ owner, name, command: value });
  });
  return { ok: true };
}
