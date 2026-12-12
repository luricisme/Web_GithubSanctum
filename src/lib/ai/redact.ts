// A copy of the token patterns of src/server/log.ts: src/lib may not import src/server (eslint), and
// every failure detail and evidence line must be cleaned before it leaves a module. A test keeps
// the two lists in step (tests/ai/failures.test.ts).

const PATTERNS: RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /Bearer\s+\S+/gi,
];

export function redactText(text: string, max = 4096): string {
  let result = text;
  for (const pattern of PATTERNS)
    result = result.replace(pattern, "[redacted]");
  return result.length > max ? `${result.slice(0, max)}…` : result;
}
