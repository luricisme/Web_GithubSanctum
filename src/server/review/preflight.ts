import { checkCopilot } from "@/server/ai/copilot-check";
import { checkReposFolder } from "@/server/ai/repo-lookup";
import { getRuntimeConfig } from "@/lib/env";
import { MODEL_NAME } from "@/lib/ai/models";
import type { ModelInfo } from "@/lib/ai/types";
import { modelFor, selectableModels } from "@/lib/models/settings";
import { loadModelSettings } from "@/server/models/store";
import { getSettings } from "@/server/settings/store";

// What a review run needs before its button is enabled (specs/007-ai-review-line-comments/research.md
// R1): a Copilot CLI that starts from THIS server process (so a PATH or sign-in that differs under the
// Windows sign-in service shows up as a plain message, not a failed run), a repos folder, and a model.
// It starts no AI run and uses no premium request.

export type Missing = "copilot" | "reposFolder" | "model";

export type Preflight =
  | {
      ok: true;
      reposFolder: string;
      models: ModelInfo[];
      defaultModel: string | null;
    }
  | {
      ok: false;
      missing: Missing;
      message: string;
      /** The Setup section that fixes it. */
      link: string;
    };

export type PreflightDeps = {
  copilot: () => Promise<{ ok: true } | { ok: false; message: string }>;
  reposFolder: () => Promise<string | null>;
  folderUsable: (
    folder: string,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  models: typeof loadModelSettings;
};

// The fixture stack has no Copilot and no repos folder (a real install never sets SANCTUM_FIXTURE_TOOLS).
const cannedPreflightDeps: PreflightDeps = {
  copilot: async () => ({ ok: true }),
  reposFolder: async () => "/fixture/repos",
  folderUsable: async () => ({ ok: true }),
  models: loadModelSettings,
};

const realPreflightDeps: PreflightDeps = {
  async copilot() {
    const result = await checkCopilot();
    if (!result.ok) return { ok: false, message: result.failure.message };
    if (!result.value.signedIn)
      return {
        ok: false,
        message:
          "Copilot CLI is installed but this app cannot see a sign-in. Run `copilot login` in a terminal, then check again.",
      };
    return { ok: true };
  },
  async reposFolder() {
    return (await getSettings()).settings.reposFolder ?? null;
  },
  async folderUsable(folder) {
    const result = await checkReposFolder(folder, { write: true });
    return result.ok
      ? { ok: true }
      : { ok: false, message: result.failure.message };
  },
  models: loadModelSettings,
};

export const defaultPreflightDeps = (): PreflightDeps =>
  getRuntimeConfig().fixtureToolsPath ? cannedPreflightDeps : realPreflightDeps;

export async function preflightReview(
  deps: PreflightDeps = defaultPreflightDeps(),
  /** Feature 009: the resolve flow checks the same things but offers its own default model. */
  flow: "review" | "resolve" = "review",
): Promise<Preflight> {
  const copilot = await deps.copilot();
  if (!copilot.ok)
    return {
      ok: false,
      missing: "copilot",
      message: copilot.message,
      link: "/setup/connections",
    };

  const folder = await deps.reposFolder();
  if (!folder)
    return {
      ok: false,
      missing: "reposFolder",
      message:
        "No repos folder is set. The review runs in a copy of the repository kept there.",
      link: "/setup/repositories",
    };
  const usable = await deps.folderUsable(folder);
  if (!usable.ok)
    return {
      ok: false,
      missing: "reposFolder",
      message: usable.message,
      link: "/setup/repositories",
    };

  const settings = await deps.models();
  const models = selectableModels(settings).filter((m) =>
    MODEL_NAME.test(m.id),
  );
  const choice = modelFor(flow, settings);
  if (models.length === 0)
    return {
      ok: false,
      missing: "model",
      message:
        "No model is chosen for the run panel. Tick at least one model and set a default for Review.",
      link: "/setup/models",
    };
  return {
    ok: true,
    reposFolder: folder,
    models,
    defaultModel: choice.model,
  };
}
