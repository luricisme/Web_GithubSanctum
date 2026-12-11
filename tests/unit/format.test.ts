import { describe, expect, it } from "vitest";
import {
  formatCount,
  formatExactDate,
  formatRelative,
  minutesBetween,
} from "@/lib/inbox/format";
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

describe("formatExactDate", () => {
  it("gives the exact UTC time for hover, focus and assistive technology", () => {
    const at = (offset: number) =>
      new Date(Date.parse(SAMPLE_NOW) - offset * 60_000);
    expect(formatExactDate(at(90))).toContain(String(at(90).getUTCFullYear()));
    expect(formatExactDate(at(90))).toMatch(/UTC$/);
    expect(formatExactDate(at(0))).not.toBe(formatExactDate(at(90)));
  });
});

describe("minutesBetween", () => {
  it("counts whole minutes and never goes negative", () => {
    const a = new Date("2026-12-10T01:00:00Z");
    expect(minutesBetween(a, new Date("2026-12-10T01:05:59Z"))).toBe(5);
    expect(minutesBetween(a, new Date("2026-12-10T00:00:00Z"))).toBe(0);
  });
});
