import { timeWords } from "@/lib/pr/time";

// A time with its exact value for assistive technology and for hover. The words come from the
// server clock, so the browser never words a time differently.
export function TimeStamp({ iso, now }: { iso: string; now: Date }) {
  const { relative, exact } = timeWords(iso, now);
  return (
    <time dateTime={iso} title={exact} className="shrink-0 text-xs text-muted">
      {relative}
      <span className="sr-only">, {exact}</span>
    </time>
  );
}
