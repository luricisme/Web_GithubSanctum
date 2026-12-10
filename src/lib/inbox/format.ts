import { SAMPLE_NOW } from "./sample-data";

export { SAMPLE_NOW };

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

// Relative text counts back from the fixed SAMPLE_NOW offset, so it never depends on the clock.
export function formatRelative(offsetMinutes: number): string {
  if (offsetMinutes < 1) return "just now";
  if (offsetMinutes < HOUR) return `${offsetMinutes} min ago`;
  if (offsetMinutes < DAY) return `${Math.floor(offsetMinutes / HOUR)} h ago`;
  if (offsetMinutes < WEEK) return `${Math.floor(offsetMinutes / DAY)} d ago`;
  return `${Math.floor(offsetMinutes / WEEK)} w ago`;
}

const exactFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function isoAt(offsetMinutes: number): string {
  return new Date(
    Date.parse(SAMPLE_NOW) - offsetMinutes * 60_000,
  ).toISOString();
}

// Same value on server and client (UTC), so hydration never differs.
export function formatExact(offsetMinutes: number): string {
  return `${exactFormat.format(new Date(isoAt(offsetMinutes)))} UTC`;
}
