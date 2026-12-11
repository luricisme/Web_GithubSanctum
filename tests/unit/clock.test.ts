import { afterEach, expect, it, vi } from "vitest";
import { now } from "@/server/clock";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("returns the real time by default", () => {
  vi.stubEnv("SANCTUM_BACKGROUND", "");
  vi.stubEnv("SANCTUM_FIXED_NOW", "2020-01-01T00:00:00Z");
  const before = Date.now();
  const value = now().getTime();
  expect(value).toBeGreaterThanOrEqual(before);
  expect(value).toBeLessThanOrEqual(Date.now());
});

it("returns the fixed time only while background is off", () => {
  vi.stubEnv("SANCTUM_BACKGROUND", "off");
  vi.stubEnv("SANCTUM_FIXED_NOW", "2026-12-10T08:00:00+07:00");
  expect(now().toISOString()).toBe("2026-12-10T01:00:00.000Z");
});
