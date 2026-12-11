import { afterEach, expect, it, vi } from "vitest";
import { logSafe, redact } from "@/server/log";

afterEach(() => {
  vi.restoreAllMocks();
});

it("redacts GitHub token shapes and bearer headers", () => {
  const classic = "ghp_" + "a".repeat(36);
  const pat = "github_pat_" + "B".repeat(30);
  const text = `token ${classic} and ${pat} and Authorization: Bearer abc.def`;
  const out = redact(text);
  expect(out).not.toContain(classic);
  expect(out).not.toContain(pat);
  expect(out).not.toContain("abc.def");
  expect(out.match(/\[redacted\]/g)).toHaveLength(3);
});

it("cuts very long values", () => {
  expect(redact("x".repeat(10_000)).length).toBeLessThan(4200);
});

it("logs one redacted line and never throws", () => {
  const spy = vi.spyOn(console, "log").mockImplementation(() => {});
  const secret = "ghs_" + "z".repeat(30);
  logSafe("fetch failed", new Error(`bad ${secret}`));
  expect(spy).toHaveBeenCalledTimes(1);
  expect(String(spy.mock.calls[0][0])).not.toContain(secret);

  const circular: Record<string, unknown> = {};
  circular.self = circular;
  expect(() => logSafe("odd", circular)).not.toThrow();
});
