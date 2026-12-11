import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isDue, mostRecentInstant, nextInstant } from "@/lib/settings/schedule";

// Local wall-clock times, so the tests pin TZ (Node reads it again when it changes).
const originalTz = process.env.TZ;
beforeEach(() => {
  process.env.TZ = "Europe/Berlin";
});
afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const local = (y: number, m: number, d: number, h: number, min = 0) =>
  new Date(y, m - 1, d, h, min, 0, 0);

describe("mostRecentInstant and nextInstant", () => {
  it("before the time today, the recent one is yesterday's and the next is today's", () => {
    const now = local(2026, 5, 10, 5, 59);
    expect(mostRecentInstant(now, "06:00")).toEqual(local(2026, 5, 9, 6));
    expect(nextInstant(now, "06:00")).toEqual(local(2026, 5, 10, 6));
  });

  it("at the time exactly, the recent one is now and the next is tomorrow's", () => {
    const now = local(2026, 5, 10, 6);
    expect(mostRecentInstant(now, "06:00")).toEqual(now);
    expect(nextInstant(now, "06:00")).toEqual(local(2026, 5, 11, 6));
  });

  it("after the time, the recent one is today's", () => {
    const now = local(2026, 5, 10, 18, 30);
    expect(mostRecentInstant(now, "06:00")).toEqual(local(2026, 5, 10, 6));
    expect(nextInstant(now, "06:00")).toEqual(local(2026, 5, 11, 6));
  });

  it("rejects a value that is not a time of day", () => {
    expect(() => mostRecentInstant(new Date(), "24:00")).toThrow(RangeError);
    expect(() => nextInstant(new Date(), "6:00")).toThrow(RangeError);
  });

  it("keeps the wall-clock time across the spring daylight-saving change", () => {
    // Berlin jumps from 02:00 to 03:00 on 2026-03-29; 06:00 stays 06:00 on both sides.
    const before = local(2026, 3, 28, 12);
    const next = nextInstant(before, "06:00");
    expect(next).toEqual(local(2026, 3, 29, 6));
    expect(next.getHours()).toBe(6);
    // 23 hours later in real time, not 24.
    expect(next.getTime() - local(2026, 3, 28, 6).getTime()).toBe(
      23 * 60 * 60 * 1000,
    );
  });

  it("puts a time that does not exist that day just after the gap", () => {
    const now = local(2026, 3, 29, 12);
    const instant = mostRecentInstant(now, "02:30");
    expect(instant.getHours()).toBe(3);
    expect(instant.getTime()).toBeLessThanOrEqual(now.getTime());
    expect(nextInstant(now, "02:30")).toEqual(local(2026, 3, 30, 2, 30));
  });

  it("keeps the wall-clock time across the autumn change", () => {
    const next = nextInstant(local(2026, 10, 24, 12), "06:00");
    expect(next).toEqual(local(2026, 10, 25, 6));
    expect(next.getTime() - local(2026, 10, 24, 6).getTime()).toBe(
      25 * 60 * 60 * 1000,
    );
  });
});

describe("isDue", () => {
  const base = {
    fetchTime: "06:00",
    lastGoodFetchAt: null,
    recordedInstants: [] as Date[],
  };

  it("is due before any fetch has been made", () => {
    expect(isDue({ ...base, now: local(2026, 5, 10, 6, 1) })).toBe(true);
  });

  it("is not due when the last good fetch is at or after the recent instant", () => {
    const now = local(2026, 5, 10, 9);
    expect(
      isDue({ ...base, now, lastGoodFetchAt: local(2026, 5, 10, 6) }),
    ).toBe(false);
    expect(
      isDue({ ...base, now, lastGoodFetchAt: local(2026, 5, 10, 8) }),
    ).toBe(false);
  });

  it("is due when the last good fetch is from before the recent instant", () => {
    expect(
      isDue({
        ...base,
        now: local(2026, 5, 10, 9),
        lastGoodFetchAt: local(2026, 5, 9, 6),
      }),
    ).toBe(true);
  });

  it("gives one due instant after several missed days", () => {
    const now = local(2026, 5, 10, 9);
    const input = { ...base, now, lastGoodFetchAt: local(2026, 5, 5, 6) };
    expect(isDue(input)).toBe(true);
    expect(
      isDue({ ...input, recordedInstants: [mostRecentInstant(now, "06:00")] }),
    ).toBe(false);
  });

  it("never offers a recorded instant again, even after a failed run", () => {
    const now = local(2026, 5, 10, 9);
    expect(
      isDue({
        ...base,
        now,
        lastGoodFetchAt: local(2026, 5, 9, 6),
        recordedInstants: [local(2026, 5, 10, 6)],
      }),
    ).toBe(false);
  });

  it("is due again at the next instant after a failed attempt", () => {
    expect(
      isDue({
        ...base,
        now: local(2026, 5, 11, 6, 1),
        lastGoodFetchAt: local(2026, 5, 9, 6),
        recordedInstants: [local(2026, 5, 10, 6)],
      }),
    ).toBe(true);
  });

  it("follows a changed fetch time: a covered day is not fetched again, a later time that has passed is due", () => {
    const now = local(2026, 5, 10, 9);
    expect(
      isDue({
        ...base,
        now,
        fetchTime: "05:00",
        lastGoodFetchAt: local(2026, 5, 10, 6),
      }),
    ).toBe(false);
    expect(
      isDue({
        ...base,
        now,
        fetchTime: "08:00",
        lastGoodFetchAt: local(2026, 5, 10, 6),
      }),
    ).toBe(true);
  });
});
