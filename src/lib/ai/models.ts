import { z } from "zod";
import { err, fail, ok, type Result } from "@/lib/ai/failures";
import type { ModelInfo } from "@/lib/ai/types";

// The model list Copilot CLI offers, read from its Agent Client Protocol (`copilot --acp`): the
// `session/new` result carries `models.availableModels` (live proof L3). Pure parsing; the process is
// started by src/server/ai/copilot-models.ts.

const modelSchema = z
  .object({
    modelId: z.string().min(1).max(200),
    name: z.string().max(200).optional(),
    description: z.string().max(500).nullish(),
    _meta: z
      .object({
        copilotUsage: z.string().max(40).nullish(),
        copilotEnablement: z.string().max(40).nullish(),
      })
      .passthrough()
      .nullish(),
  })
  .passthrough();

const resultSchema = z.object({
  models: z.object({
    availableModels: z.array(modelSchema).max(500),
    currentModelId: z.string().max(200).nullish(),
  }),
});

export type ModelList = {
  models: ModelInfo[];
  currentModelId: string | null;
  /** Ids left out because they could not be a safe `--model` value (not counting duplicates). */
  skipped: number;
};

/** A model name that can be given to `--model` (it can never read as a flag). */
export const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/;

/**
 * The list from a `session/new` result: one entry per model id (the real list names `auto` twice, the
 * first entry wins), in the order Copilot gave. An id that could not be passed to `--model` is dropped.
 */
export function parseAcpModels(result: unknown): Result<ModelList> {
  const parsed = resultSchema.safeParse(result);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return err(
      fail(
        "invalid_output",
        `model list: ${issue.path.join(".") || "result"}: ${issue.code}`,
      ),
    );
  }
  const current = parsed.data.models.currentModelId ?? null;
  const seen = new Set<string>();
  const models: ModelInfo[] = [];
  let skipped = 0;
  for (const entry of parsed.data.models.availableModels) {
    if (seen.has(entry.modelId)) continue;
    seen.add(entry.modelId);
    if (!MODEL_NAME.test(entry.modelId)) {
      skipped += 1;
      continue;
    }
    const enablement = entry._meta?.copilotEnablement ?? null;
    models.push({
      id: entry.modelId,
      name: entry.name || entry.modelId,
      description: entry.description ?? null,
      usage: entry._meta?.copilotUsage ?? null,
      enabled: enablement === null || enablement === "enabled",
      isDefault: entry.modelId === current,
    });
  }
  return ok({ models, currentModelId: current, skipped });
}
