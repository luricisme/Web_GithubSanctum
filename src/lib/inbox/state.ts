import { z } from "zod";

export const FORCED_STATES = [
  "loading",
  "empty-none",
  "empty-hidden",
  "empty-unconnected",
  "empty-no-match",
  "failed",
] as const;

export type ForcedState = (typeof FORCED_STATES)[number];
export type InboxState = "ready" | ForcedState;

const forcedState = z.enum(FORCED_STATES);

// Reads the `state` query parameter. Anything that is not exactly one known value (missing,
// unknown, different case, repeated) means `ready`; it never throws (contracts/inbox-states.md).
export function parseState(value: unknown): InboxState {
  const parsed = forcedState.safeParse(value);
  return parsed.success ? parsed.data : "ready";
}
