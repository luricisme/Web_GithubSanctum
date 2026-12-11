import { afterEach, beforeEach, expect, it, vi } from "vitest";

const startBackground = vi.fn();
vi.mock("@/server/background", () => ({ startBackground }));

beforeEach(() => {
  startBackground.mockClear();
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "phase-production-server");
  vi.stubEnv("SANCTUM_BACKGROUND", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

async function register() {
  const { register } = await import("../../src/instrumentation");
  await register();
}

it("starts the background service in the Node runtime", async () => {
  await register();
  expect(startBackground).toHaveBeenCalledTimes(1);
});

it("starts nothing in the edge runtime", async () => {
  vi.stubEnv("NEXT_RUNTIME", "edge");
  await register();
  expect(startBackground).not.toHaveBeenCalled();
});

it("starts nothing while the production build runs", async () => {
  vi.stubEnv("NEXT_PHASE", "phase-production-build");
  await register();
  expect(startBackground).not.toHaveBeenCalled();
});

it("starts nothing under SANCTUM_BACKGROUND=off", async () => {
  vi.stubEnv("SANCTUM_BACKGROUND", "off");
  await register();
  expect(startBackground).not.toHaveBeenCalled();
});
