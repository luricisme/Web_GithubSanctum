import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PAGES } from "../../scripts/inbox-pages.mjs";
import { PR_PAGES } from "../../scripts/pr-pages.mjs";
import { SETUP_PAGES } from "../../scripts/setup-pages.mjs";
import { SETUP_SECTIONS } from "@/lib/settings/sections";
import { PR_VIEWS, VIEWS } from "../e2e/helpers/views";

const read = (file: string) => readFileSync(file, "utf8");

it("renders the same inbox views in the Hallmark gate and the e2e tests", () => {
  expect(PAGES).toEqual(VIEWS.map((view) => view.path));
});

it("renders the same PR pages in the Hallmark gate and the e2e tests (Feature 004)", () => {
  expect(PR_PAGES).toEqual(PR_VIEWS.map((view) => view.path));
});

it("renders every Setup section in the Hallmark gate", () => {
  expect(SETUP_PAGES).toEqual(SETUP_SECTIONS.map((section) => section.href));
});

it("keeps the Design checks step in the static job without adding a job", () => {
  const ci = read(".github/workflows/ci.yml");
  expect(ci).toMatch(
    /name: Design checks\s+run: npm run check:tokens && npm run check:contrast && npm run check:hairline/,
  );
});

it("makes the CI gate wait for every other job", () => {
  const ci = read(".github/workflows/ci.yml").replace(/\r\n/g, "\n");
  const jobs = [
    ...ci.slice(ci.indexOf("\njobs:\n")).matchAll(/^ {2}([a-z0-9_-]+):$/gm),
  ].map((m) => m[1]);
  const needs = /ci-gate:[\s\S]*?needs: \[([^\]]+)\]/.exec(ci)![1].split(", ");
  expect([...needs].sort()).toEqual(jobs.filter((j) => j !== "ci-gate").sort());
});

it("gives every job that runs the app a database and builds before the bundle check (Feature 003)", () => {
  const ci = read(".github/workflows/ci.yml").replace(/\r\n/g, "\n");
  const job = (name: string) => {
    const start = ci.indexOf(`\n  ${name}:\n`);
    expect(start, `job ${name}`).toBeGreaterThan(-1);
    const next = ci.slice(start + 1).search(/\n {2}[a-z-]+:\n/);
    return ci.slice(start, next === -1 ? undefined : start + 1 + next);
  };
  for (const name of ["e2e", "visual", "perf", "sloplint"]) {
    expect(job(name), name).toMatch(/services:\s+postgres:/);
    expect(job(name), name).toMatch(/DATABASE_URL: postgres:\/\/sanctum:/);
  }
  expect(job("static")).toMatch(/npm run build\s+- run: npm run check:bundle/);
});
it("pins the same Node major in .nvmrc and package.json engines (FR-003)", () => {
  const major = Number(read(".nvmrc").trim().replace(/^v/, "").split(".")[0]);
  const engines = JSON.parse(read("package.json")).engines.node;
  expect(engines).toBe(`>=${major} <${major + 1}`);
});

it("makes npm fail early on another Node major (FR-003)", () => {
  expect(read(".npmrc")).toMatch(/^engine-strict=true$/m);
});

it("binds the dev and production servers to the loopback address (FR-032)", () => {
  const scripts = JSON.parse(read("package.json")).scripts;
  expect(scripts.dev).toContain("-H 127.0.0.1");
  expect(scripts.start).toContain("-H 127.0.0.1");
});
