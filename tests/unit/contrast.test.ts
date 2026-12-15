import { describe, expect, it } from "vitest";
import {
  checkContrast,
  contrastRatio,
  oklchToSrgb,
} from "../../scripts/check-contrast.mjs";

const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

describe("contrastRatio (WCAG 2.x)", () => {
  it("is 21 for black on white and 1 for white on white", () => {
    expect(contrastRatio(rgb("#000000"), rgb("#ffffff"))).toBeCloseTo(21, 5);
    expect(contrastRatio(rgb("#ffffff"), rgb("#ffffff"))).toBeCloseTo(1, 5);
  });

  it("puts #777 on white at about 4.48: below 4.5, above 3", () => {
    const ratio = contrastRatio(rgb("#777777"), rgb("#ffffff"));
    expect(ratio).toBeGreaterThan(4.4);
    expect(ratio).toBeLessThan(4.5);
    expect(checkContrast(css("#777777", "#ffffff"), [pair(4.5)])).toHaveLength(
      2,
    );
    expect(checkContrast(css("#777777", "#ffffff"), [pair(3)])).toEqual([]);
  });
});

describe("oklchToSrgb", () => {
  it("converts a mid grey", () => {
    const [r, g, b] = oklchToSrgb(0.6, 0, 0);
    for (const channel of [r, g, b])
      expect(Math.abs(channel - 128)).toBeLessThan(1.5);
  });

  it("converts a saturated red", () => {
    const [r, g, b] = oklchToSrgb(0.6279, 0.2577, 29.23);
    expect(Math.abs(r - 255)).toBeLessThan(1.5);
    expect(g).toBeLessThan(1.5);
    expect(b).toBeLessThan(1.5);
  });
});

describe("checkContrast", () => {
  it("passes a pair that meets its minimum in both themes", () => {
    const sheet = `:root { --a: oklch(0.2 0 0); --b: oklch(0.98 0 0); }
      @media (prefers-color-scheme: dark) { :root { --a: oklch(0.95 0 0); --b: oklch(0.2 0 0); } }`;
    expect(checkContrast(sheet, [pair(4.5)])).toEqual([]);
  });

  it("names the theme, tokens, ratio and requirement when a pair fails", () => {
    const [light, dark] = checkContrast(css("#777777", "#ffffff"), [pair(4.5)]);
    expect(light).toMatch(/light/);
    expect(light).toContain("--a");
    expect(light).toContain("--b");
    expect(light).toMatch(/4\.4\d/);
    expect(light).toMatch(/4\.5/);
    expect(dark).toMatch(/dark/);
  });

  it("fails a pair that names a missing token, naming the token and the theme", () => {
    const failures = checkContrast(css("#000000", "#ffffff"), [
      { fg: "--missing", bg: "--b", min: 4.5, note: "x" },
    ]);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toContain("--missing");
    expect(failures[0]).toMatch(/light/);
    expect(failures[1]).toMatch(/dark/);
  });

  it("fails when a token has no value in the dark block", () => {
    const sheet = `:root { --a: #000000; --b: #ffffff; }
      @media (prefers-color-scheme: dark) { :root { --b: #000000; } }`;
    const failures = checkContrast(sheet, [pair(3)]);
    expect(failures.some((f) => f.includes("--a") && /dark/.test(f))).toBe(
      true,
    );
  });

  it("resolves var() references", () => {
    const sheet = `:root { --base: #000000; --a: var(--base); --b: #ffffff; }
      @media (prefers-color-scheme: dark) { :root { --base: #ffffff; --a: var(--base); --b: #000000; } }`;
    expect(checkContrast(sheet, [pair(4.5)])).toEqual([]);
  });
});

describe("light-dark() tokens (feature 008)", () => {
  it("fills both themes from one light-dark() declaration", () => {
    const sheet = `:root { --a: light-dark(#000000, #ffffff); --b: light-dark(#ffffff, #000000); }`;
    expect(checkContrast(sheet, [pair(4.5)])).toEqual([]);
  });

  it("fails the dark theme when the dark half of light-dark() does not meet the minimum", () => {
    const sheet = `:root { --a: light-dark(#000000, #777777); --b: light-dark(#ffffff, #888888); }`;
    const failures = checkContrast(sheet, [pair(4.5)]);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(/dark/);
  });

  it("splits light-dark() at the top-level comma, not inside oklch()", () => {
    const sheet = `:root { --a: light-dark(oklch(17% 0.005 260), oklch(96% 0.005 260)); --b: light-dark(oklch(99.6% 0.005 260), oklch(14% 0.005 260)); }`;
    expect(checkContrast(sheet, [pair(4.5)])).toEqual([]);
  });

  it("counts a var() alias of a light-dark() token as declared for both themes", () => {
    const sheet = `:root { --base: light-dark(#000000, #ffffff); --a: var(--base); --b: light-dark(#ffffff, #000000); }`;
    expect(checkContrast(sheet, [pair(4.5)])).toEqual([]);
  });

  it("still reports a bare literal colour in :root as missing for the dark theme", () => {
    const sheet = `:root { --a: #000000; --b: light-dark(#ffffff, #000000); }`;
    const failures = checkContrast(sheet, [pair(3)]);
    expect(failures.some((f) => f.includes("--a") && /dark/.test(f))).toBe(
      true,
    );
  });

  it("does not let an alias of a light-only token slip through as declared for dark", () => {
    const sheet = `:root { --base: #000000; --a: var(--base); --b: light-dark(#ffffff, #000000); }`;
    const failures = checkContrast(sheet, [pair(3)]);
    expect(failures.some((f) => f.includes("--a") && /dark/.test(f))).toBe(
      true,
    );
  });

  it("keeps reading the old media-query format", () => {
    const sheet = `:root { --a: #000000; --b: #ffffff; }
      @media (prefers-color-scheme: dark) { :root { --a: #ffffff; --b: #000000; } }`;
    expect(checkContrast(sheet, [pair(4.5)])).toEqual([]);
  });
});

function pair(min: number) {
  return { fg: "--a", bg: "--b", min, note: "test" };
}

function css(fg: string, bg: string) {
  return `:root { --a: ${fg}; --b: ${bg}; }
    @media (prefers-color-scheme: dark) { :root { --a: ${fg}; --b: ${bg}; } }`;
}
