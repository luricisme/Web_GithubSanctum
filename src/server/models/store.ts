import { sql } from "drizzle-orm";
import { MODEL_NAME } from "@/lib/ai/models";
import type { ModelList } from "@/lib/ai/models";
import {
  validateChoices,
  type Choices,
  type ModelSettingsView,
  type StoredList,
} from "@/lib/models/settings";
import { now } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { modelSettings } from "@/server/db/schema";

// The model choices (specs/006-setup-rules-models/data-model.md, `model_settings`): one row, created
// with defaults on first use. A model read changes only `last_list` and `listed_at`.

type Row = typeof modelSettings.$inferSelect;

function toView(row: Row): ModelSettingsView {
  const list = row.lastList as StoredList | null;
  return {
    ticked: row.ticked.filter((id) => MODEL_NAME.test(id)),
    reviewDefault: row.reviewDefault,
    resolveDefault: row.resolveDefault,
    list: list && Array.isArray(list.models) ? list : null,
    listedAt: row.listedAt?.toISOString() ?? null,
  };
}

async function row(): Promise<Row> {
  const db = getDb();
  await db.insert(modelSettings).values({ id: 1 }).onConflictDoNothing();
  const [found] = await db.select().from(modelSettings);
  return found;
}

export async function loadModelSettings(): Promise<ModelSettingsView> {
  return toView(await row());
}

/** Stores the last good list and when it was read; ticks and defaults stay as they are. */
export async function storeList(list: ModelList, at: Date = now()) {
  const stored: StoredList = {
    models: list.models,
    currentModelId: list.currentModelId,
    skipped: list.skipped,
  };
  await row();
  await getDb()
    .update(modelSettings)
    .set({ lastList: stored, listedAt: at, updatedAt: sql`now()` });
}

export async function saveChoices(
  next: Choices,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const view = toView(await row());
  const checked = validateChoices(view, next);
  if (!checked.ok) return checked;
  const ticked = [...new Set(next.ticked)];
  await getDb()
    .update(modelSettings)
    .set({
      ticked,
      reviewDefault: next.reviewDefault,
      resolveDefault: next.resolveDefault,
      updatedAt: sql`now()`,
    });
  return { ok: true };
}
