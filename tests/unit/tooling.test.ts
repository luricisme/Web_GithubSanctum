import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PAGES } from "../../scripts/inbox-pages.mjs";
import { VIEWS } from "../e2e/helpers/views";

const read = (file: string) => readFileSync(file, "utf8");

it("renders the same inbox views in the Hallmark gate and the e2e tests", () => {
  expect(PAGES).toEqual(VIEWS.map((view) => view.path));
});

it("keeps the Design checks step in the static job without adding a job", () => {
  const ci = read(".github/workflows/ci.yml");
  expect(ci).toMatch(
    /name: Design checks\s+run: npm run check:tokens && npm run check:contrast && npm run check:hairline/,
  );
  expect(ci).toMatch(
    /needs: \[static, unit, integration, e2e, visual, perf, sloplint\]/,
  );
});

it("pins the same Node major in .nvmrc and package.json engines (FR-003)", () => {
  const major = Number(read(".nvmrc").trim().replace(/^v/, "").split(".")[0]);
  const engines = JSON.parse(read("package.json")).engines.node;
  expect(engines).toBe(`>=${major} <${major + 1}`);
});

it("makes npm fail early on another Node major (FR-003)", () => {
  expect(read(".npmrc")).toMatch(/^engine-strict=true$/m);
});
