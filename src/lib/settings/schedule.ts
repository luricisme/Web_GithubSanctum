// The daily fetch time as pure functions (contracts/background-service.md, "Scheduler"). They take
// the current time as an argument and read the local wall clock, so they are tested with fixed
// dates and a fixed TZ and never touch the clock themselves.

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseTime(fetchTime: string): { hours: number; minutes: number } {
  const match = TIME_PATTERN.exec(fetchTime);
  if (!match) throw new RangeError(`Not a time of day: ${fetchTime}`);
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

/**
 * The instant of `fetchTime` on a given local day. A time that does not exist that day (the clock
 * jumps over it) lands just after the gap, which is where `Date` puts it.
 */
function onDay(day: Date, fetchTime: string, offsetDays: number): Date {
  const { hours, minutes } = parseTime(fetchTime);
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() + offsetDays,
    hours,
    minutes,
    0,
    0,
  );
}

/** The latest local wall-clock `HH:MM` at or before `now`. */
export function mostRecentInstant(now: Date, fetchTime: string): Date {
  const today = onDay(now, fetchTime, 0);
  return today.getTime() <= now.getTime() ? today : onDay(now, fetchTime, -1);
}

/** The first local wall-clock `HH:MM` strictly after `now`. */
export function nextInstant(now: Date, fetchTime: string): Date {
  const today = onDay(now, fetchTime, 0);
  return today.getTime() > now.getTime() ? today : onDay(now, fetchTime, 1);
}

export type DueInput = {
  now: Date;
  fetchTime: string;
  lastGoodFetchAt: Date | null;
  /** `scheduled_for` of every run already attempted, whatever its result. */
  recordedInstants: Date[];
};

/**
 * Due when the most recent instant is later than the last good fetch and was never attempted.
 * Several missed days give one instant (the latest), so one catch-up fetch, and a failed attempt
 * is not repeated until the next instant.
 */
export function isDue({
  now,
  fetchTime,
  lastGoodFetchAt,
  recordedInstants,
}: DueInput): boolean {
  const instant = mostRecentInstant(now, fetchTime);
  if (lastGoodFetchAt && lastGoodFetchAt.getTime() >= instant.getTime()) {
    return false;
  }
  return !recordedInstants.some((at) => at.getTime() === instant.getTime());
}
