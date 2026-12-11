"use server";

import {
  failure,
  setDiffLayoutInput,
  setDoneInput,
  setViewedInput,
  SUCCESS,
  type PrActionResult,
} from "@/lib/pr/actions";
import { now } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { logSafe } from "@/server/log";
import { setDoneMark, setViewedMark } from "@/server/pr/marks";
import { updateSettings } from "@/server/settings/store";

// Server actions of the PR page (contracts/pr-detail-data-and-states.md, "Server actions"). Each
// one parses its input with Zod, answers `{ ok: true }` or `{ ok: false, code, message }`, writes
// only to the local database and never throws to the client. None of them talks to GitHub.

/** Marks a file of a stored pull request viewed or not, at the file's current content. */
export async function setViewed(input: unknown): Promise<PrActionResult> {
  const parsed = setViewedInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const refused = await setViewedMark(getDb(), parsed.data, now());
    return refused ? failure(refused) : SUCCESS;
  } catch (error) {
    logSafe("the viewed mark could not be saved", error);
    return failure("unavailable");
  }
}

/** Marks a general comment or review summary of a stored pull request done or not. */
export async function setDone(input: unknown): Promise<PrActionResult> {
  const parsed = setDoneInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const refused = await setDoneMark(getDb(), parsed.data, now());
    return refused ? failure(refused) : SUCCESS;
  } catch (error) {
    logSafe("the done mark could not be saved", error);
    return failure("unavailable");
  }
}

/** Saves the diff layout (unified or split) for every pull request. */
export async function setDiffLayout(input: unknown): Promise<PrActionResult> {
  const parsed = setDiffLayoutInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    await updateSettings({ diffLayout: parsed.data.layout });
    return SUCCESS;
  } catch (error) {
    logSafe("the diff layout could not be saved", error);
    return failure("unavailable");
  }
}
