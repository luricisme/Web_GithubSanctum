import { describe, expect, it } from "vitest";
import {
  CLONE_FETCH_MS,
  DEFAULT_LIMITS,
  IDLE_MS,
  MAX_OUTPUT_BYTES,
  MAX_RUN_MS,
  PUSH_MS,
  QUICK_MS,
  clampLimits,
} from "@/lib/ai/limits";

describe("limits", () => {
  it("has the initial values of data-model.md", () => {
    expect(DEFAULT_LIMITS.timeoutMs).toBe(10 * 60_000);
    expect(MAX_RUN_MS).toBe(20 * 60_000);
    expect(IDLE_MS).toBe(120_000);
    expect(MAX_OUTPUT_BYTES).toBe(8 * 1024 * 1024);
    expect(QUICK_MS).toBe(30_000);
    expect(CLONE_FETCH_MS).toBe(10 * 60_000);
    expect(PUSH_MS).toBe(2 * 60_000);
  });

  it("uses the defaults when nothing is given", () => {
    expect(clampLimits()).toEqual(DEFAULT_LIMITS);
  });

  it("never raises a value above the maximum", () => {
    const clamped = clampLimits({
      timeoutMs: 99 * 60_000,
      idleMs: 1e12,
      maxOutputBytes: 1e12,
    });
    expect(clamped.timeoutMs).toBe(MAX_RUN_MS);
    expect(clamped.maxOutputBytes).toBe(MAX_OUTPUT_BYTES);
    expect(clamped.idleMs).toBeLessThanOrEqual(IDLE_MS * 5);
  });

  it("keeps a smaller value and falls back on zero, negative or non-finite", () => {
    expect(clampLimits({ timeoutMs: 2_000 }).timeoutMs).toBe(2_000);
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(clampLimits({ timeoutMs: bad }).timeoutMs).toBe(
        DEFAULT_LIMITS.timeoutMs,
      );
  });
});
