import {
  formatExactDate,
  formatRelative,
  minutesBetween,
} from "@/lib/inbox/format";

/** A time as the server words it: the same text on the server and in the browser. */
export function timeWords(
  iso: string,
  now: Date,
): { relative: string; exact: string } {
  const date = new Date(iso);
  return {
    relative: formatRelative(minutesBetween(date, now)),
    exact: formatExactDate(date),
  };
}
