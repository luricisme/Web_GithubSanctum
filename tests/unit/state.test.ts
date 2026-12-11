import { describe, expect, it } from "vitest";
import {
  FORCED_NOTICES,
  FORCED_STATES,
  parseNotice,
  parseState,
} from "@/lib/inbox/state";

describe("parseNotice", () => {
  it.each(FORCED_NOTICES)("returns %s for its own value", (notice) => {
    expect(parseNotice(notice)).toBe(notice);
  });

  it("means no notice for anything else, and never throws", () => {
    for (const value of [undefined, "", "nope", "Partial", ["partial"], 3]) {
      expect(parseNotice(value)).toBeUndefined();
    }
  });
});

describe("parseState", () => {
  it.each(FORCED_STATES)("returns %s for its own value", (state) => {
    expect(parseState(state)).toBe(state);
  });

  it("lists the seven forced states", () => {
    expect([...FORCED_STATES]).toEqual([
      "loading",
      "empty-none",
      "empty-hidden",
      "empty-unconnected",
      "empty-no-match",
      "failed",
      "service-down",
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
