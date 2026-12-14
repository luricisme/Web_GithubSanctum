"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MODEL_NAME } from "@/lib/ai/models";
import type { AiFailureReason } from "@/lib/ai/failures";
import type { ModelSettingsView } from "@/lib/models/settings";
import { timeWords } from "@/lib/pr/time";
import { now } from "@/server/clock";
import { logSafe } from "@/server/log";
import { readModelList as readList } from "@/server/models/read";
import {
  loadModelSettings,
  saveChoices,
  storeList,
} from "@/server/models/store";

// Server actions of the Models section (contracts/setup-actions.md). Every action parses its input
// with Zod, answers in plain words and never returns or logs an exception object.

export type ReadModelsResult =
  | { ok: true; settings: ModelSettingsView; readAgo: string | null }
  | { ok: false; message: string; reason: AiFailureReason | "storage" };

export type SaveModelsResult = { ok: true } | { ok: false; message: string };

/** Reads the list from Copilot CLI (no prompt, no AI run) and stores it when it is good. */
export async function readModelList(): Promise<ReadModelsResult> {
  try {
    const listed = await readList();
    if (!listed.ok)
      return {
        ok: false,
        message: listed.failure.message,
        reason: listed.failure.reason,
      };
    await storeList(listed.value);
    revalidatePath("/setup/models");
    const settings = await loadModelSettings();
    return {
      ok: true,
      settings,
      readAgo: settings.listedAt
        ? timeWords(settings.listedAt, now()).relative
        : null,
    };
  } catch (error) {
    logSafe("reading the model list failed", error);
    return {
      ok: false,
      reason: "storage",
      message:
        "The list could not be saved. Check that the local database is running, then try again.",
    };
  }
}

const modelId = z.string().regex(MODEL_NAME);

export async function saveModelChoices(
  input: unknown,
): Promise<SaveModelsResult> {
  const parsed = z
    .object({
      ticked: z.array(modelId).max(500),
      reviewDefault: modelId.nullable(),
      resolveDefault: modelId.nullable(),
    })
    .safeParse(input);
  if (!parsed.success)
    return { ok: false, message: "That value is not valid." };
  try {
    const saved = await saveChoices(parsed.data);
    if (saved.ok) revalidatePath("/setup/models");
    return saved;
  } catch (error) {
    logSafe("saving the model choices failed", error);
    return {
      ok: false,
      message:
        "That could not be saved. Check that the local database is running, then try again.",
    };
  }
}
