"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDesktop, openDataFolder as openInShell } from "@/lib/desktop/bridge";
import {
  KEY_NAME,
  NO_ANSWER_REMOVE,
  NOT_AVAILABLE,
  REMOVE_FAILED,
} from "@/lib/keys/messages";
import { removeKeys as removeSaved } from "@/server/keys";
import { logSafe } from "@/server/log";

// Server actions of Setup, Connections in the desktop app (specs/014-desktop-app/contracts/keys-ui.md).

type Result = { ok: boolean; message: string };

const serviceSchema = z.enum(["github", "jira", "zephyr"]);

/** Runs after the user confirmed the dialog of KeyForm. */
export async function removeKeys(service: string): Promise<Result> {
  if (!isDesktop()) return { ok: false, message: NOT_AVAILABLE };
  const parsed = serviceSchema.safeParse(service);
  if (!parsed.success)
    return { ok: false, message: "That value is not valid." };
  try {
    if (!(await removeSaved(parsed.data)))
      return { ok: false, message: REMOVE_FAILED };
  } catch {
    logSafe(`removing the ${parsed.data} keys failed`);
    return { ok: false, message: NO_ANSWER_REMOVE };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: `The ${KEY_NAME[parsed.data]} key was removed.` };
}

export async function openDataFolder(): Promise<{ ok: boolean }> {
  try {
    await openInShell();
    return { ok: true };
  } catch {
    logSafe("opening the data folder failed");
    return { ok: false };
  }
}
