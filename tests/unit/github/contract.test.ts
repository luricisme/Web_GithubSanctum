import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { githubFetch } from "@/server/github";
import {
  loadFixtures,
  matchFixture,
  describeRequest,
} from "../../support/fixtures";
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

it("allows the x-github-sso header, which carries only organisation ids", () => {
  const dir = mkdtempSync(join(tmpdir(), "fixtures-"));
  writeFileSync(
    join(dir, "get-sso.json"),
    JSON.stringify({
      request: { method: "GET", path: "/user/repos" },
      response: {
        status: 200,
        headers: { "x-github-sso": "partial-results; organizations=1001" },
        body: [],
      },
      recordedAt: "2026-12-10",
      note: "sso partial",
    }),
  );
  expect(loadFixtures(dir)).toHaveLength(1);
});

it("rejects two fixtures that answer the same request", () => {
  const dir = mkdtempSync(join(tmpdir(), "fixtures-"));
  const fixture = {
    request: { method: "POST", path: "/graphql", operation: "InboxSearch" },
    response: { status: 200, body: {} },
    recordedAt: "2026-12-10",
    note: "dup",
  };
  writeFileSync(join(dir, "a.json"), JSON.stringify(fixture));
  writeFileSync(join(dir, "b.json"), JSON.stringify(fixture));
  expect(() => loadFixtures(dir)).toThrow(/same request as a\.json/);
});

const fx = (request: Record<string, unknown>) =>
  ({
    request: { method: "POST", path: "/graphql", ...request },
    response: { status: 200, headers: {}, body: {} },
    recordedAt: "2026-12-10",
    note: "x",
  }) as Parameters<typeof matchFixture>[0][number];

it("matches a GraphQL fixture by operation and variables, most specific first", () => {
  const generic = fx({ operation: "InboxSearch" });
  const page1 = fx({
    operation: "InboxSearch",
    variables: { q: "is:pr author:me", after: null },
  });
  const incoming = {
    method: "POST",
    path: "/graphql",
    search: new URLSearchParams(),
    graphql: {
      operationName: "InboxSearch",
      variables: { q: "is:pr author:me" },
    },
  };
  expect(matchFixture([generic, page1], incoming)).toBe(page1);
  expect(
    matchFixture([generic, page1], {
      ...incoming,
      graphql: { operationName: "Other", variables: {} },
    }),
  ).toBeUndefined();
  expect(
    matchFixture([page1], {
      ...incoming,
      graphql: {
        operationName: "InboxSearch",
        variables: { q: "is:pr author:me", after: "c1" },
      },
    }),
  ).toBeUndefined();
});

it("matches a REST fixture on URL parameters and names the operation when nothing matches", async () => {
  const page2 = fx({
    method: "GET",
    path: "/user/repos",
    query: { page: "2" },
  });
  const search = (value: string) => new URLSearchParams({ page: value });
  const base = { method: "GET", path: "/user/repos" };
  expect(matchFixture([page2], { ...base, search: search("2") })).toBe(page2);
  expect(
    matchFixture([page2], { ...base, search: search("3") }),
  ).toBeUndefined();
  expect(
    describeRequest({
      method: "POST",
      path: "/graphql",
      search: new URLSearchParams(),
      graphql: { operationName: "InboxSearch" },
    }),
  ).toBe("POST /graphql (InboxSearch)");
});
