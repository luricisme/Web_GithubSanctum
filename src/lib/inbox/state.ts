import { z } from "zod";

export const FORCED_STATES = [
  "loading",
  "empty-none",
  "empty-hidden",
  "empty-unconnected",
  "empty-no-match",
  "failed",
  "service-down",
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

// ?notice=<name> shows the ready inbox with one of the three notices, so each can be reviewed like
// a state. Anything else means no forced notice; it never throws.
export const FORCED_NOTICES = [
  "out_of_date",
  "partial",
  "rate_limited",
] as const;

export type ForcedNotice = (typeof FORCED_NOTICES)[number];

const forcedNotice = z.enum(FORCED_NOTICES);

export function parseNotice(value: unknown): ForcedNotice | undefined {
  const parsed = forcedNotice.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
