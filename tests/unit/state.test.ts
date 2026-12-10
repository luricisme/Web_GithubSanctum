import { describe, expect, it } from "vitest";
import { FORCED_STATES, parseState } from "@/lib/inbox/state";

describe("parseState", () => {
  it.each(FORCED_STATES)("returns %s for its own value", (state) => {
    expect(parseState(state)).toBe(state);
  });

  it("lists the six forced states", () => {
    expect([...FORCED_STATES]).toEqual([
      "loading",
      "empty-none",
      "empty-hidden",
      "empty-unconnected",
      "empty-no-match",
      "failed",
    ]);
  });

  it("falls back to ready for no value, an unknown value or a repeated value", () => {
    expect(parseState(undefined)).toBe("ready");
    expect(parseState("")).toBe("ready");
    expect(parseState("nope")).toBe("ready");
    expect(parseState(["loading", "failed"])).toBe("ready");
    expect(parseState(["loading"])).toBe("ready");
  });

  it("is case-sensitive and does not treat ready as a forced state", () => {
    expect(parseState("Loading")).toBe("ready");
    expect(parseState("FAILED")).toBe("ready");
    expect(parseState("ready")).toBe("ready");
  });
});
