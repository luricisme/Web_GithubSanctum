import { afterEach, describe, expect, it } from "vitest";
import {
  cancelActiveRun,
  isLiveRun,
  registerRun,
  unregisterRun,
} from "@/server/review/active-runs";

afterEach(() => {
  unregisterRun(5);
  unregisterRun("resolve:5");
});

describe("active runs", () => {
  it("keeps review ids and resolve keys apart", async () => {
    const cancelled: string[] = [];
    registerRun(5, { cancel: async () => void cancelled.push("review") });
    registerRun("resolve:5", {
      cancel: async () => void cancelled.push("resolve"),
    });
    expect(isLiveRun(5)).toBe(true);
    expect(isLiveRun("resolve:5")).toBe(true);
    expect(await cancelActiveRun("resolve:5")).toBe(true);
    expect(cancelled).toEqual(["resolve"]);
    unregisterRun("resolve:5");
    expect(isLiveRun("resolve:5")).toBe(false);
    expect(isLiveRun(5)).toBe(true);
    expect(await cancelActiveRun("resolve:6")).toBe(false);
  });
});
