import { describe, expect, it } from "vitest";
import { formatCount, formatExact, formatRelative } from "@/lib/inbox/format";
import { SAMPLE_NOW } from "@/lib/inbox/sample-data";

describe("formatCount", () => {
  it("keeps small numbers whole and compacts thousands", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(120)).toBe("120");
    expect(formatCount(999)).toBe("999");
    expect(formatCount(12_345)).toBe("12.3k");
    expect(formatCount(10_000)).toBe("10k");
  });
});

describe("formatRelative", () => {
  it("is stable relative to SAMPLE_NOW", () => {
    expect(formatRelative(0)).toBe("just now");
    expect(formatRelative(30)).toBe("30 min ago");
    expect(formatRelative(3 * 60)).toBe("3 h ago");
    expect(formatRelative(2 * 24 * 60)).toBe("2 d ago");
    expect(formatRelative(40 * 24 * 60)).toBe("5 w ago");
  });
});

describe("formatExact", () => {
  it("gives the exact UTC time for hover, focus and assistive technology", () => {
    const expected = new Date(Date.parse(SAMPLE_NOW) - 90 * 60_000);
    expect(formatExact(90)).toContain(String(expected.getUTCFullYear()));
    expect(formatExact(90)).toMatch(/UTC$/);
    expect(formatExact(0)).not.toBe(formatExact(90));
  });
});
