import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTokenBlocks } from "../../scripts/check-contrast.mjs";

const css = readFileSync("src/styles/tokens.css", "utf8");
const { root, dark, reduced } = parseTokenBlocks(css);

const range = (prefix: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);

// Names fixed by specs/002-design-foundation/contracts/tokens.md.
const BASE_COLORS = [
  "paper",
  "paper-2",
  "paper-3",
  "ink",
  "ink-2",
  "muted",
  "rule",
  "accent",
  "accent-ink",
  "focus",
].map((n) => `--color-${n}`);

// Roles from specs/002-design-foundation/data-model.md (SemanticRole).
const ROLES = [
  "source-github",
  "source-ai",
  "source-mine",
  "diff-add",
  "diff-remove",
  "diff-context",
  "diff-highlight",
  "ci-passing",
  "ci-failing",
  "ci-pending",
  "ci-none",
  "review-approved",
  "review-changes",
  "review-pending",
  "label-draft",
  "label-new",
  "label-changed",
  "destructive",
];

const NON_COLOR = [
  "--font-body",
  "--font-display",
  "--font-mono",
  ...["xs", "sm", "base", "lg", "xl", "2xl", "3xl"].map((s) => `--text-${s}`),
  "--leading-tight",
  "--leading-normal",
  "--weight-regular",
  "--weight-medium",
  "--weight-strong",
  "--space-unit",
  ...range("--space-", 1, 12),
  "--radius-card",
  "--radius-pill",
  "--radius-control",
  "--rule-hair",
  "--shadow-card",
  "--shadow-pop",
  "--duration-fast",
  "--duration-base",
  "--duration-slow",
  "--ease-standard",
  "--ease-out",
];

describe("tokens.css", () => {
  it("defines every token from contracts/tokens.md in :root", () => {
    const missing = [...BASE_COLORS, ...NON_COLOR].filter(
      (name) => !root.has(name),
    );
    expect(missing).toEqual([]);
  });

  it("defines every color token in the dark block too", () => {
    const colors = [...root.keys()].filter((name) =>
      name.startsWith("--color-"),
    );
    expect(colors.length).toBeGreaterThan(0);
    expect(colors.filter((name) => !dark.has(name))).toEqual([]);
  });

  it("gives every role a mark and a tint, in both themes", () => {
    const expected = ROLES.flatMap((r) => [`--color-${r}`, `--color-${r}-bg`]);
    expect(expected.filter((name) => !root.has(name))).toEqual([]);
    expect(expected.filter((name) => !dark.has(name))).toEqual([]);
  });

  it("sets every --duration-* to 0ms under prefers-reduced-motion", () => {
    const durations = [...root.keys()].filter((n) =>
      n.startsWith("--duration-"),
    );
    expect(durations.length).toBeGreaterThan(0);
    for (const name of durations) expect(reduced.get(name)).toBe("0ms");
  });
});
