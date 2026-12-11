// Safe server logging: anything that looks like a GitHub token is redacted and long values are
// cut, so a token cannot reach a log through an error message or a command's output (SC-005).

const PATTERNS: RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /Bearer\s+\S+/gi,
];

const MAX_LENGTH = 4096;

export function redact(text: string): string {
  let result = text;
  for (const pattern of PATTERNS)
    result = result.replace(pattern, "[redacted]");
  return result.length > MAX_LENGTH
    ? `${result.slice(0, MAX_LENGTH)}…`
    : result;
}

function describe(detail: unknown): string {
  if (detail === undefined) return "";
  if (detail instanceof Error) return detail.message;
  if (typeof detail === "string") return detail;
  try {
    return JSON.stringify(detail) ?? "";
  } catch {
    return "[unprintable]";
  }
}

/** Logs one line to the server console. Never throws. */
export function logSafe(message: string, detail?: unknown): void {
  try {
    const extra = describe(detail);
    console.log(redact(extra ? `${message}: ${extra}` : message));
  } catch {
    // logging must never break the caller
  }
}
