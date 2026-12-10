import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { githubFetch } from "@/server/github";
import { loadFixtures } from "../../support/fixtures";
import { takeUnhandled } from "../../support/msw-server";

it("serves GET /rate_limit from the recorded fixture (Story 3, scenario 1)", async () => {
  const fixture = loadFixtures().find((f) => f.request.path === "/rate_limit");
  const response = await githubFetch("/rate_limit");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(fixture?.response.body);
});

it("fails an unrecorded request with a message naming the fixture (Story 3, scenario 3)", async () => {
  const response = await githubFetch("/nonexistent");
  expect(response.ok).toBe(false);
  expect(takeUnhandled()).toEqual([
    "No recorded fixture for GET /nonexistent. Record one (see tests/fixtures/github/README.md).",
  ]);
});

it("blocks requests to any other host (Story 3, scenario 2)", async () => {
  const response = await fetch("https://example.com/anything");
  expect(response.ok).toBe(false);
  expect(takeUnhandled()).toEqual([
    "Blocked request to https://example.com/anything: unit tests run offline and only recorded GitHub fixtures are served.",
  ]);
});

it("rejects a malformed fixture file", () => {
  const dir = mkdtempSync(join(tmpdir(), "fixtures-"));
  writeFileSync(
    join(dir, "get-broken.json"),
    JSON.stringify({ request: { method: "GET" } }),
  );
  expect(() => loadFixtures(dir)).toThrow(/Malformed fixture get-broken\.json/);
});

it("rejects a fixture that still carries an authorization header", () => {
  const dir = mkdtempSync(join(tmpdir(), "fixtures-"));
  const leaked = {
    request: { method: "GET", path: "/user" },
    response: { status: 200, headers: { Authorization: "token x" }, body: {} },
    recordedAt: "2026-12-10",
    note: "leaked header",
  };
  writeFileSync(join(dir, "get-user.json"), JSON.stringify(leaked));
  expect(() => loadFixtures(dir)).toThrow(/Malformed fixture get-user\.json/);
});
