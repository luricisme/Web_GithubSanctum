import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("pins the Playwright CI image to the installed @playwright/test version", () => {
  const installed = JSON.parse(
    readFileSync("node_modules/@playwright/test/package.json", "utf8"),
  ).version;
  const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
  const tags = [
    ...workflow.matchAll(/mcr\.microsoft\.com\/playwright:v([\w.-]+?)-noble/g),
  ].map((m) => m[1]);
  expect(tags.length).toBeGreaterThan(0);
  expect(new Set(tags)).toEqual(new Set([installed]));
});
