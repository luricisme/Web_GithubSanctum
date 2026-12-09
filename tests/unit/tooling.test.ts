import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (file: string) => readFileSync(file, "utf8");

it("pins the same Node major in .nvmrc and package.json engines (FR-003)", () => {
  const major = Number(read(".nvmrc").trim().replace(/^v/, "").split(".")[0]);
  const engines = JSON.parse(read("package.json")).engines.node;
  expect(engines).toBe(`>=${major} <${major + 1}`);
});

it("makes npm fail early on another Node major (FR-003)", () => {
  expect(read(".npmrc")).toMatch(/^engine-strict=true$/m);
});
