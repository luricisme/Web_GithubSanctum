"use server";

import {
  failure,
  OPEN_MAX_AGE_MS,
  OPEN_MAX_FUTURE_MS,
  recordOpenInput,
  setDiffLayoutInput,
  setDoneInput,
  setViewedInput,
  SUCCESS,
  type PrActionResult,
} from "@/lib/pr/actions";
import { eq } from "drizzle-orm";
import { now } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { pullRequests } from "@/server/db/schema";
import { logSafe } from "@/server/log";
import { setDoneMark, setViewedMark } from "@/server/pr/marks";
import { recordOpenState } from "@/server/pr/open-state";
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

/**
 * Records that I opened a pull request and saw the data loaded at `loadedAt` (research R2). The
 * only write after a view, and called by the page once it has mounted with live data, never for a
 * stored copy. Refuses a PR that is not stored and a time that is not recent.
 */
export async function recordOpen(input: unknown): Promise<PrActionResult> {
  const parsed = recordOpenInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  const loadedAt = new Date(parsed.data.loadedAt);
  const age = now().getTime() - loadedAt.getTime();
  if (age > OPEN_MAX_AGE_MS || age < -OPEN_MAX_FUTURE_MS) {
    return failure("invalid_input");
  }
  try {
    const db = getDb();
    const [stored] = await db
      .select({ nodeId: pullRequests.nodeId })
      .from(pullRequests)
      .where(eq(pullRequests.nodeId, parsed.data.nodeId))
      .limit(1);
    if (!stored) return failure("not_stored");
    await recordOpenState(db, parsed.data.nodeId, loadedAt);
    return SUCCESS;
  } catch (error) {
    logSafe("the opening could not be recorded", error);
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
