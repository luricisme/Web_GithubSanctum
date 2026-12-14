import { err, fail, ok, type Result } from "@/lib/ai/failures";
import { parseAcpModels, type ModelList } from "@/lib/ai/models";
import { getRuntimeConfig } from "@/lib/env";
import { listModels } from "@/server/ai/copilot-models";
import { runCommand } from "@/server/exec";

// Reading the model list for the Models section (specs/006-setup-rules-models/research.md R6): the
// real `copilot --acp` read of feature 005, or, in the fixture stack, a canned entry, so no test
// ever starts the real Copilot. At most one read runs at a time; a second caller joins it.

type Source = () => Promise<Result<ModelList>>;

let inFlight: Promise<Result<ModelList>> | null = null;

/** Runs `source` once; callers that arrive meanwhile get the same answer. */
export function singleFlight(source: Source): Promise<Result<ModelList>> {
  inFlight ??= source().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** The fixture stack's canned `copilot-models` entry: the `session/new` result as JSON on stdout. */
async function cannedList(): Promise<Result<ModelList>> {
  const canned = await runCommand("copilot-models", [], { timeoutMs: 10_000 });
  if (!canned.ok)
    return err(
      fail(
        canned.exitCode === null ? "copilot_not_installed" : "copilot_failed",
        canned.stderr,
      ),
    );
  let json: unknown;
  try {
    json = JSON.parse(canned.stdout);
  } catch {
    return err(fail("invalid_output", "the canned model list is not JSON"));
  }
  return parseAcpModels(json);
}

const realList: Source = async () => {
  const listed = await listModels();
  return listed.ok
    ? ok({
        models: listed.value.models,
        currentModelId: listed.value.currentModelId,
        skipped: listed.value.skipped,
      })
    : listed;
};

export function readModelList(): Promise<Result<ModelList>> {
  return singleFlight(
    getRuntimeConfig().fixtureToolsPath ? cannedList : realList,
  );
}
