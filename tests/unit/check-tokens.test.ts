import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scanRepo, scanSource } from "../../scripts/check-tokens.mjs";

const dir = join(__dirname, "fixtures", "tokens");
const scan = (name: string) =>
  scanSource(readFileSync(join(dir, name), "utf8"), name);

describe("check-tokens scanner", () => {
  it.each(["good.tsx.fixture", "good.css.fixture"])("passes %s", (name) => {
    expect(scan(name)).toEqual([]);
  });

  it.each([
    ["bad-hex.tsx.fixture", 1, "#fff"],
    ["bad-rgb.css.fixture", 2, "rgb(0 0 0)"],
    ["bad-font-family.css.fixture", 2, "Arial"],
    ["bad-font-size.css.fixture", 2, "14px"],
    ["bad-arbitrary-length.tsx.fixture", 1, "13px"],
    ["bad-arbitrary-color.tsx.fixture", 1, "#fff"],
  ])("fails %s with file, line and value", (name, line, value) => {
    const failures = scan(name);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures[0]).toMatchObject({ file: name, line });
    expect(failures[0].value).toContain(value);
  });

  it("allows 0, 100% and var(--rule-hair)", () => {
    const css = `.a { margin: 0; width: 100%; border-width: var(--rule-hair); }`;
    expect(scanSource(css, "a.css")).toEqual([]);
  });

  it("flags Tailwind palette utilities that bypass the tokens", () => {
    const failures = scanSource(
      `export const a = <p className="text-red-500 bg-white" />;`,
      "a.tsx",
    );
    expect(failures.map((f) => f.value)).toEqual(["text-red-500", "bg-white"]);
  });

  it("ignores values that only appear in comments", () => {
    const src = `/* old: #fff */\n// color: #000\nexport const a = 1;\n`;
    expect(scanSource(src, "a.ts")).toEqual([]);
  });
});

describe("light-dark() colours (feature 008)", () => {
  it("flags a light-dark(oklch(...)) written in a component", () => {
    const failures = scanSource(
      "export const a = `light-dark(oklch(0.9 0 0), oklch(0.2 0 0))`;",
      "a.tsx",
    );
    expect(failures.length).toBeGreaterThan(0);
    expect(failures[0].rule).toBe("color literal");
  });

  it("does not flag the same colours in the token file, which the repo scan excludes", () => {
    // scanRepo skips src/styles/tokens.css, the one place light-dark(oklch(...)) is written.
    expect(
      scanRepo().filter((f) => f.file === "src/styles/tokens.css"),
    ).toEqual([]);
  });
});
