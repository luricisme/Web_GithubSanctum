"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isDesktop } from "@/lib/desktop/bridge";
import { savedKeys } from "@/lib/env";
import { NO_ANSWER, NOT_AVAILABLE, saveText } from "@/lib/keys/messages";
import { parseKeys, type FieldErrors } from "@/lib/keys/schema";
import { startRefresh } from "@/server/inbox/fetch-run";
import { finishFirstStart, saveKeys as checkAndSave } from "@/server/keys";
import { logSafe } from "@/server/log";

// Server actions of the key forms (specs/014-desktop-app/contracts/keys-ui.md). An answer never holds
// a value that was entered, and a failure is logged by name only.

export type SaveKeysResult = {
  ok: boolean;
  message?: string;
  /** One sentence per wrong field; nothing was checked or saved then. */
  errors?: FieldErrors;
};

export async function saveKeys(input: {
  service: string;
  fields: Record<string, string>;
}): Promise<SaveKeysResult> {
  if (!isDesktop()) return { ok: false, message: NOT_AVAILABLE };
  const parsed = parseKeys(input);
  if (!parsed) return { ok: false, message: "That value is not valid." };
  if ("errors" in parsed) return { ok: false, errors: parsed.errors };
  try {
    const hadKey = savedKeys()[parsed.keys.service];
    const result = saveText(await checkAndSave(parsed.keys), hadKey);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch {
    logSafe(`saving the ${parsed.keys.service} keys failed`);
    return { ok: false, message: NO_ANSWER };
  }
}

/** Finish and Skip: the first-start screen does not come back, and the inbox fills itself. */
export async function finishWelcome(): Promise<void> {
  if (isDesktop()) {
    try {
      await finishFirstStart();
      if (savedKeys().github) await startRefresh();
    } catch {
      // The inbox says what is wrong with the database; the screen comes back at the next start.
      logSafe("finishing the first-start screen failed");
    }
  }
  redirect("/");
}
