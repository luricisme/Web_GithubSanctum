import { z } from "zod";
import type { PrRef } from "@/lib/pr/address";
import type { AiFailure } from "@/lib/ai/failures";

// Shapes shared by the Copilot integration (specs/005-copilot-cli-spike/data-model.md).

const OID = /^[0-9a-f]{40}$/;
const NAME = /^[A-Za-z0-9._-]+$/;
const FULL_NAME = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

/** What an operation needs to know about one PR. Built from data feature 004 already reads. */
export const prTargetSchema = z.object({
  owner: z.string().regex(NAME),
  repo: z.string().regex(NAME),
  number: z.number().int().positive(),
  headOid: z.string().regex(OID),
  baseOid: z.string().regex(OID),
  /** Data, never an option; checked again before a push. */
  headRefName: z.string().min(1).max(250),
  baseRefName: z.string().min(1).max(250),
  headRepo: z.string().regex(FULL_NAME),
  baseRepo: z.string().regex(FULL_NAME),
  /**
   * Any remote `normaliseRemoteUrl` accepts: a GitHub URL in the app, a local path or
   * `http://127.0.0.1:<port>/…` in tests. Compared by its normalised key, never as typed.
   */
  cloneUrl: z.string().min(1).max(2048),
});

export type PrTarget = z.infer<typeof prTargetSchema> & PrRef;

export type WorktreeOutcome = "created" | "reused" | "moved";

export type Worktree = {
  path: string;
  clonePath: string;
  target: PrTarget;
  headOid: string;
  outcome: WorktreeOutcome;
};

export type Leftover = {
  kind:
    | "folder_without_registration"
    | "registration_without_folder"
    | "stale_lock"
    | "stale_prompt_folder";
  path: string;
  clonePath?: string;
};

export type RunKind = "review" | "fix";

export type DeniedTool = { tool: string; argument?: string; at: string };

export type AiRunMeta = {
  kind: RunKind;
  headOid: string;
  model: string | null;
  cliVersion: string | null;
  cliPath: string | null;
  startedAt: string;
  durationMs: number;
  filesChanged: string[];
  denied: DeniedTool[];
  worktreePath: string;
};

export type AiRunResult =
  | { ok: true; output: unknown; meta: AiRunMeta }
  | { ok: false; failure: AiFailure; meta: AiRunMeta };

export type ModelInfo = {
  /** What `--model` takes, for example `claude-sonnet-5.5`. */
  id: string;
  name: string;
  description: string | null;
  /** Cost class Copilot shows, for example `1x`, `15x`, `0.33x`. */
  usage: string | null;
  enabled: boolean;
  /** The model Copilot would use without `--model`. */
  isDefault: boolean;
};

export type PushAttempt =
  | { outcome: "pushed"; pushedOid: string; branch: string; repo: string }
  | { outcome: "failed"; failure: AiFailure; branch: string; repo: string };
