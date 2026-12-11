// Small text helpers for everything that comes from GitHub (spec FR-024). Pure and server-safe.

/** Removes control characters except newline and tab. */
export function stripControl(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, "");
}

// Bidirectional overrides and isolates, and zero-width characters: invisible, so they could make a
// path or a login look like another one.
const INVISIBLE =
  /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Shows invisible characters as `\u{…}` escapes, for paths and logins. */
export function visibleEscapes(text: string): string {
  return text.replace(
    INVISIBLE,
    (char) => `\\u{${char.codePointAt(0)!.toString(16).toUpperCase()}}`,
  );
}

/** The first non-empty line as plain text, with Markdown markers removed, cut to `max` characters. */
export function excerpt(text: string, max = 120): string {
  const firstLine =
    stripControl(text)
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? "";
  const plain = firstLine
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^(?:#{1,6}|>|[-*+]|\d+\.)\s+/, "")
    .replace(/[`*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const characters = Array.from(plain);
  return characters.length > max
    ? `${characters.slice(0, max - 1).join("")}…`
    : plain;
}

/** The 7-character form of a commit id. */
export function shortOid(oid: string): string {
  return oid.slice(0, 7);
}
