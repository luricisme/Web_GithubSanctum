import { z } from "zod";
import { diffLayoutSchema } from "@/lib/settings/schema";

// The inputs and results shared by the PR page's server actions. They live here, not in
// src/app/pr/actions.ts, because a "use server" file may export async functions only.

export const setViewedInput = z.object({
  nodeId: z.string().min(1).max(200),
  path: z.string().min(1).max(4096),
  viewed: z.boolean(),
});
export type SetViewedInput = z.infer<typeof setViewedInput>;

export const setDoneInput = z.object({
  nodeId: z.string().min(1).max(200),
  itemId: z.string().min(1).max(200),
  done: z.boolean(),
});
export type SetDoneInput = z.infer<typeof setDoneInput>;

export const recordOpenInput = z.object({
  nodeId: z.string().min(1).max(200),
  loadedAt: z.iso.datetime(),
});
export type RecordOpenInput = z.infer<typeof recordOpenInput>;

/** A `loadedAt` older than this, or later than the clock by more than a minute, is refused. */
export const OPEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const OPEN_MAX_FUTURE_MS = 60 * 1000;

export const setDiffLayoutInput = z.object({ layout: diffLayoutSchema });

export type PrActionCode =
  | "invalid_input"
  | "not_stored"
  | "unknown_file"
  | "unknown_item"
  | "unavailable";

export type PrActionResult =
  { ok: true } | { ok: false; code: PrActionCode; message: string };

// Plain words for the person; nothing from the database or from GitHub.
const MESSAGES: Record<PrActionCode, string> = {
  invalid_input: "That change was not understood, so nothing was saved.",
  not_stored: "This pull request is not in your inbox, so marks are not saved.",
  unknown_file: "That file is not in this pull request, so nothing was saved.",
  unknown_item:
    "That comment is not in this pull request, so nothing was saved.",
  unavailable:
    "That could not be saved. Check that the local database is running, then try again.",
};

export const failure = (code: PrActionCode): PrActionResult => ({
  ok: false,
  code,
  message: MESSAGES[code],
});

export const SUCCESS: PrActionResult = { ok: true };
