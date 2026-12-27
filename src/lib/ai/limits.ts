// Limits of an AI run and of the commands around it. Initial values from specs/005-copilot-cli-spike/
// data-model.md; the decision record fixes the final ones after the live proofs.

const MIN = 60_000;

export const DEFAULT_RUN_MS = 10 * MIN;
export const MAX_RUN_MS = 20 * MIN;
export const IDLE_MS = 120_000;
export const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
export const QUICK_MS = 30_000;
export const CLONE_FETCH_MS = 10 * MIN;
export const PUSH_MS = 2 * MIN;
/** Feature 009: a quick check is a project command; it gets 5 minutes and 2 MiB of output. */
export const QUICK_CHECK_MS = 5 * MIN;
export const QUICK_CHECK_BYTES = 2 * 1024 * 1024;

export type Limits = {
  timeoutMs: number;
  idleMs: number;
  maxOutputBytes: number;
};

export const DEFAULT_LIMITS: Limits = {
  timeoutMs: DEFAULT_RUN_MS,
  idleMs: IDLE_MS,
  maxOutputBytes: MAX_OUTPUT_BYTES,
};

const MAXIMUMS: Limits = {
  timeoutMs: MAX_RUN_MS,
  idleMs: IDLE_MS * 5,
  maxOutputBytes: MAX_OUTPUT_BYTES,
};

/** Caller values are clamped to the maximums; zero, negative or non-finite values fall back. */
export function clampLimits(partial: Partial<Limits> = {}): Limits {
  const pick = (key: keyof Limits): number => {
    const value = partial[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
      return DEFAULT_LIMITS[key];
    return Math.min(value, MAXIMUMS[key]);
  };
  return {
    timeoutMs: pick("timeoutMs"),
    idleMs: pick("idleMs"),
    maxOutputBytes: pick("maxOutputBytes"),
  };
}
