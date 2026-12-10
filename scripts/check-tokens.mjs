// Raw-value check (spec FR-009, research R9). Fails when a colour, font family, font size, length
// or Tailwind arbitrary value is written outside src/styles/tokens.css. Allowlist: 0, 100% and
// var(--rule-hair).
// shortcut: pattern matching, so a value built by string concatenation is missed; the sloplint
// render tier covers what reaches the screen.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const SRC = "src";
const EXCLUDED = ["src/styles/tokens.css", "src/fonts/"];

const UNIT = "(?:px|rem|em|pt|ch)";
const LENGTH = new RegExp(`(?<![\\w.#-])\\d*\\.?\\d+${UNIT}\\b`, "g");
const COLOR_FN =
  /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\([^)]*\)/g;
const HEX = /#([0-9a-fA-F]{3,8})\b/g;
const PALETTE =
  /(?<![\w-])(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|shadow|decoration|accent|caret)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})(?:\/\d+)?(?![\w-])/g;
const ARBITRARY = /[\w-]-\[([^\]\s]+)\]/g;
const TS_FONT_FAMILY = /\bfontFamily\s*:\s*["'`](?!var\()([^"'`]+)/g;
const TS_NUMERIC =
  /\b(?:fontSize|padding\w*|margin\w*|gap|borderRadius)\s*:\s*([1-9]\d*(?:\.\d+)?)(?![\w%.])/g;
const CSS_DECLARATION = /([a-zA-Z-]+)\s*:\s*([^;{}]+)(?=[;}])/g;

const blank = (text) => text.replace(/[^\n]/g, " ");

function kindOf(file) {
  return /\.css$/.test(file.replace(/\.fixture$/, "")) ? "css" : "ts";
}

function stripComments(text, kind) {
  let out = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (kind === "ts")
    out = out.replace(
      /(^|[^:\w"'`])\/\/.*$/gm,
      (m, p) => p + blank(m.slice(p.length)),
    );
  return out;
}

function isHexColor(digits) {
  if (![3, 4, 6, 8].includes(digits.length)) return false;
  // 3 and 4 digits need a letter, so "#123" (an issue number) is not read as a colour.
  return digits.length >= 6 || /[a-f]/i.test(digits);
}

const withoutVar = (value) => value.replace(/var\([^)]*\)/g, "");

/**
 * Scans one file's text.
 * @param {string} text
 * @param {string} file repo-relative path, used for the report and to pick css or ts rules
 * @returns {{ file: string, line: number, value: string, rule: string }[]}
 */
export function scanSource(text, file) {
  const kind = kindOf(file);
  const code = stripComments(text, kind);
  const lineAt = (index) => code.slice(0, index).split("\n").length;
  const seen = new Set();
  const failures = [];
  const add = (index, value, rule) => {
    const line = lineAt(index);
    const key = `${line}:${value}`;
    if (seen.has(key)) return;
    seen.add(key);
    failures.push({ file, line, value, rule });
  };

  for (const m of code.matchAll(COLOR_FN)) add(m.index, m[0], "color literal");
  for (const m of code.matchAll(HEX)) {
    if (isHexColor(m[1])) add(m.index, m[0], "color literal");
  }
  for (const m of code.matchAll(PALETTE)) add(m.index, m[0], "palette utility");
  for (const m of code.matchAll(ARBITRARY)) {
    const inner = withoutVar(m[1]);
    if (new RegExp(`\\d${UNIT}\\b`).test(inner)) {
      add(m.index + m[0].indexOf("["), inner, "arbitrary value");
    }
  }

  if (kind === "css") {
    for (const m of code.matchAll(CSS_DECLARATION)) {
      const [, prop, rawValue] = m;
      const value = rawValue.trim();
      if (value.startsWith("var(")) continue;
      const at = m.index + m[0].indexOf(rawValue);
      if (prop === "font-family") add(at, value, "font family literal");
      else if (prop === "font-size" && /\d/.test(value))
        add(at, value, "font size literal");
      for (const length of withoutVar(value).matchAll(LENGTH)) {
        if (parseFloat(length[0]) !== 0)
          add(at + length.index, length[0], "length literal");
      }
    }
  } else {
    for (const m of code.matchAll(TS_FONT_FAMILY))
      add(m.index, m[1].trim(), "font family literal");
    for (const m of code.matchAll(TS_NUMERIC))
      add(m.index, m[1], "length literal");
    for (const m of code.matchAll(LENGTH)) {
      if (parseFloat(m[0]) !== 0) add(m.index, m[0], "length literal");
    }
  }
  return failures.sort((a, b) => a.line - b.line);
}

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.(css|tsx?)$/.test(entry)) yield path;
  }
}

export function scanRepo(root = SRC) {
  const failures = [];
  for (const path of walk(root)) {
    const file = relative(".", path).split(sep).join("/");
    if (EXCLUDED.some((ex) => file === ex || file.startsWith(ex))) continue;
    failures.push(...scanSource(readFileSync(path, "utf8"), file));
  }
  return failures;
}

function main() {
  const failures = scanRepo();
  if (failures.length > 0) {
    for (const f of failures)
      console.error(`${f.file}:${f.line}  ${f.value}  (${f.rule})`);
    console.error(
      `check:tokens: ${failures.length} raw value(s) outside tokens.css`,
    );
    process.exit(1);
  }
  console.log("check:tokens: no raw values outside tokens.css");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
