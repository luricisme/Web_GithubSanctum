// Which changed files a rule's file scope covers (specs/007-ai-review-line-comments/research.md R13).
// The patterns are the safe subset that `normalisePattern` accepts: `*` (inside one path segment), `**`
// (any number of segments) and `?` (one character). A pattern without a slash, such as `*.groovy`,
// is matched against the file name at any depth; one with a slash, such as `src/api/**`, against the
// whole path from the repository root. Matching is case-sensitive. An empty list covers every file.
// Iterative on purpose: no regular expression, so no pattern can make it backtrack for long.

/** `*` and `?` inside one segment, by the usual two-pointer walk with one saved star position. */
function matchSegment(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let resume = 0;
  while (t < text.length) {
    if (p < pattern.length && (pattern[p] === "?" || pattern[p] === text[t])) {
      p += 1;
      t += 1;
    } else if (p < pattern.length && pattern[p] === "*") {
      star = p;
      resume = t;
      p += 1;
    } else if (star !== -1) {
      p = star + 1;
      resume += 1;
      t = resume;
    } else {
      return false;
    }
  }
  while (p < pattern.length && pattern[p] === "*") p += 1;
  return p === pattern.length;
}

/** Segment-wise match with `**`, by dynamic programming over (pattern segment, path segment). */
function matchPath(patternSegments: string[], pathSegments: string[]): boolean {
  const rows = patternSegments.length;
  const cols = pathSegments.length;
  // reach[j] is true when the first i pattern segments can match the first j path segments.
  let reach = new Array<boolean>(cols + 1).fill(false);
  reach[0] = true;
  for (let i = 0; i < rows; i += 1) {
    const next = new Array<boolean>(cols + 1).fill(false);
    const segment = patternSegments[i];
    if (segment === "**") {
      let any = false;
      for (let j = 0; j <= cols; j += 1) {
        any = any || reach[j];
        next[j] = any;
      }
    } else {
      for (let j = 1; j <= cols; j += 1)
        next[j] = reach[j - 1] && matchSegment(segment, pathSegments[j - 1]);
    }
    reach = next;
  }
  return reach[cols];
}

function matchesOne(pattern: string, path: string): boolean {
  const pathSegments = path.split("/").filter((s) => s !== "");
  if (pathSegments.length === 0) return false;
  const clean = pattern.replace(/^\.\//, "");
  if (!clean.includes("/")) {
    if (clean === "**") return true;
    return matchSegment(clean, pathSegments[pathSegments.length - 1]);
  }
  const patternSegments = clean.split("/").filter((s) => s !== "");
  // `src/api/` and `src/api` cover everything under that folder, as a folder name does in .gitignore.
  if (pattern.endsWith("/")) patternSegments.push("**");
  return matchPath(patternSegments, pathSegments);
}

/** True when `path` (forward slashes, relative) is covered by the scope; an empty scope covers all. */
export function matchesScope(
  path: string,
  patterns: readonly string[],
): boolean {
  if (patterns.length === 0) return true;
  return patterns.some((pattern) => matchesOne(pattern, path));
}
