const MINUTE = 1;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

// 12345 -> "12.3k"; whole thousands drop the decimal ("10k").
export function formatCount(value: number): string {
  if (value < 1000) return String(value);
  const thousands = Math.round(value / 100) / 10;
  return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
}

// Relative text for a number of minutes ago. The server computes it from its clock and passes the
// words to the client, so the two never disagree.
export function formatRelative(offsetMinutes: number): string {
  if (offsetMinutes < 1) return "just now";
  if (offsetMinutes < HOUR) return `${offsetMinutes} min ago`;
  if (offsetMinutes < DAY) return `${Math.floor(offsetMinutes / HOUR)} h ago`;
  if (offsetMinutes < WEEK) return `${Math.floor(offsetMinutes / DAY)} d ago`;
  return `${Math.floor(offsetMinutes / WEEK)} w ago`;
}

/** Whole minutes between two instants, never negative. */
export function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 60_000));
}

const exactFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

// Same value on server and client (UTC), so hydration never differs.
export function formatExactDate(date: Date): string {
  return `${exactFormat.format(date)} UTC`;
}

// The machine's own time zone, for the Setup pages: they are drawn on the server only, so there is
// no client rendering to disagree with.
const localFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  hour12: false,
});

export function formatLocalDate(date: Date): string {
  return localFormat.format(date);
}

const localTimeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "14:32" in the machine's own time zone; drawn on the server only, like the Setup times. */
export function formatLocalTime(date: Date): string {
  return localTimeFormat.format(date);
}

const localDayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "full" });

/** "Sunday, 27 December 2026" in the machine's own time zone; drawn on the server only. */
export function formatLocalDay(date: Date): string {
  return localDayFormat.format(date);
}
