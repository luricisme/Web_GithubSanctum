// Contrast check (spec FR-008, research R8). Resolves both themes from src/styles/tokens.css and
// checks every pair in src/styles/contrast-pairs.json against its WCAG 2.x minimum ratio.
// shortcut: WCAG 2.x ratio, not APCA; upgrade if the product needs APCA.
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const TOKENS_FILE = "src/styles/tokens.css";
const PAIRS_FILE = "src/styles/contrast-pairs.json";

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

// Splits css into top-level `prelude { body }` blocks by brace matching.
function topLevelBlocks(css) {
  const blocks = [];
  let depth = 0;
  let start = 0;
  let open = -1;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === "{") {
      if (depth === 0) open = i;
      depth++;
    } else if (css[i] === "}") {
      depth--;
      if (depth === 0) {
        blocks.push({
          prelude: css.slice(start, open).trim(),
          body: css.slice(open + 1, i),
        });
        start = i + 1;
      }
    }
  }
  return blocks;
}

function declarations(body) {
  const map = new Map();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
    map.set(m[1], m[2].trim());
  }
  return map;
}

// `light-dark(a, b)` (feature 008): returns [a, b], splitting at the top-level comma only, so the
// commas-free oklch(...) arguments stay whole. Null for any other value.
function splitLightDark(value) {
  const m = value.match(/^light-dark\(([\s\S]*)\)$/);
  if (!m) return null;
  let depth = 0;
  for (let i = 0; i < m[1].length; i++) {
    const c = m[1][i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0)
      return [m[1].slice(0, i).trim(), m[1].slice(i + 1).trim()];
  }
  return null;
}

const ALIAS = /^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/;

/**
 * Raw (unresolved) token declarations per block. A `light-dark(a, b)` value in `:root` puts `a` in
 * `root` and `b` in `dark`; a `var(--x)` alias is declared for both themes only when `--x` is.
 * @returns {{ root: Map<string,string>, dark: Map<string,string>, reduced: Map<string,string> }}
 */
export function parseTokenBlocks(css) {
  const result = { root: new Map(), dark: new Map(), reduced: new Map() };
  for (const block of topLevelBlocks(stripComments(css))) {
    if (block.prelude === ":root") {
      for (const [k, v] of declarations(block.body)) {
        const pair = splitLightDark(v);
        if (pair) {
          result.root.set(k, pair[0]);
          result.dark.set(k, pair[1]);
        } else result.root.set(k, v);
      }
    } else if (block.prelude.startsWith("@media")) {
      const target = /prefers-color-scheme:\s*dark/.test(block.prelude)
        ? result.dark
        : /prefers-reduced-motion:\s*reduce/.test(block.prelude)
          ? result.reduced
          : null;
      if (!target) continue;
      for (const inner of topLevelBlocks(block.body)) {
        if (inner.prelude === ":root") {
          for (const [k, v] of declarations(inner.body)) target.set(k, v);
        }
      }
    }
  }
  // Aliases to a token declared for both themes are declared for both (repeat for alias chains).
  for (let changed = true; changed;) {
    changed = false;
    for (const [k, v] of result.root) {
      const target = v.match(ALIAS)?.[1];
      if (target && !result.dark.has(k) && result.dark.has(target)) {
        result.dark.set(k, v);
        changed = true;
      }
    }
  }
  return result;
}

const toLinear = (c) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const toGamma = (c) =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;

/** OKLCH to sRGB, channels 0..255, clipped to the sRGB gamut. */
export function oklchToSrgb(l, c, hDeg) {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return lin.map(
    (v) => Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255,
  );
}

/** WCAG relative luminance of an [r, g, b] colour with 0..255 channels. */
const luminance = ([r, g, b]) =>
  0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

/** WCAG 2.x contrast ratio between two [r, g, b] colours. */
export function contrastRatio(fg, bg) {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Returns [r, g, b] or null when the value is not a colour this check understands.
// Alpha is ignored: a translucent token is checked as if opaque.
function parseColor(value) {
  const v = value.trim();
  const hex = v.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((d) => d + d).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  const fn = v.match(/^(oklch|rgba?)\(\s*([^)]*)\)$/i);
  if (!fn) return null;
  const parts = fn[2]
    .split("/")[0]
    .split(/[\s,]+/)
    .filter(Boolean);
  if (parts.length < 3) return null;
  if (fn[1].toLowerCase() === "oklch") {
    const l = parts[0].endsWith("%")
      ? parseFloat(parts[0]) / 100
      : parseFloat(parts[0]);
    const nums = [l, parseFloat(parts[1]), parseFloat(parts[2])];
    return nums.some(Number.isNaN) ? null : oklchToSrgb(...nums);
  }
  const channels = parts
    .slice(0, 3)
    .map((p) =>
      p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p),
    );
  return channels.some(Number.isNaN) ? null : channels;
}

// Resolves var() references inside one theme; returns a colour string or null.
function resolveValue(name, theme, seen = new Set()) {
  let value = theme.get(name);
  if (value === undefined || seen.has(name)) return null;
  seen.add(name);
  const ref = value.match(/^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/);
  return ref ? resolveValue(ref[1], theme, seen) : value;
}

/**
 * Checks every pair in both themes.
 * @param {string} css contents of tokens.css
 * @param {{fg: string, bg: string, min: number, note?: string}[]} pairs
 * @returns {string[]} one line per failure
 */
export function checkContrast(css, pairs) {
  const { root, dark } = parseTokenBlocks(css);
  const themes = [
    ["light", root, root],
    // Dark values must be written in the dark block; a token left out of it is a failure.
    ["dark", new Map([...root, ...dark]), dark],
  ];
  const failures = [];
  for (const [themeName, theme, declared] of themes) {
    for (const { fg, bg, min } of pairs) {
      const colors = [];
      let broken = false;
      for (const token of [fg, bg]) {
        if (!declared.has(token)) {
          failures.push(
            `${themeName}: token ${token} is missing (pair ${fg} on ${bg})`,
          );
          broken = true;
          continue;
        }
        const color = parseColor(resolveValue(token, theme) ?? "");
        if (!color) {
          failures.push(
            `${themeName}: token ${token} is not a colour this check can read (pair ${fg} on ${bg})`,
          );
          broken = true;
        }
        colors.push(color);
      }
      if (broken) continue;
      const ratio = contrastRatio(colors[0], colors[1]);
      if (ratio < min) {
        failures.push(
          `${themeName}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, required ${min}:1`,
        );
      }
    }
  }
  return failures;
}

function main() {
  for (const file of [TOKENS_FILE, PAIRS_FILE]) {
    if (!existsSync(file)) {
      console.error(`check:contrast: ${file} not found`);
      process.exit(1);
    }
  }
  const pairs = JSON.parse(readFileSync(PAIRS_FILE, "utf8"));
  if (!Array.isArray(pairs) || pairs.length === 0) {
    console.error(`check:contrast: ${PAIRS_FILE} lists no pairs`);
    process.exit(1);
  }
  const failures = checkContrast(readFileSync(TOKENS_FILE, "utf8"), pairs);
  if (failures.length > 0) {
    for (const line of failures) console.error(line);
    console.error(`check:contrast: ${failures.length} failure(s)`);
    process.exit(1);
  }
  console.log(`check:contrast: ${pairs.length} pairs pass in light and dark`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
