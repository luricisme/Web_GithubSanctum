import { formatExactDate, formatLocalTime } from "@/lib/inbox/format";

// When GitHub was last read for what is on screen. The server words it, so the browser never
// words a time differently; the exact date is on hover, on focus and for assistive technology.
export function LoadedLine({ loadedAt }: { loadedAt: string }) {
  const date = new Date(loadedAt);
  const exact = formatExactDate(date);
  return (
    <p className="m-0 text-xs text-muted">
      <time
        dateTime={loadedAt}
        title={exact}
        tabIndex={0}
        className="rounded-sm"
      >
        Loaded {formatLocalTime(date)}
        <span className="sr-only">, {exact}</span>
      </time>
    </p>
  );
}
