import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fetchPrDetail } from "@/server/github";
import { isReadOnlyGraphql } from "../../support/fixtures";
import { recordingClient } from "../../support/github-test-client";

// Nothing in this feature writes to GitHub (spec SC-005; contracts/github-operations.md,
// "Contract tests" 7).

describe("read-only", () => {
  it("sends only query documents and GET requests for every recorded PR", async () => {
    const { client, seen } = recordingClient();
    for (const [owner, repo, number] of [
      ["lumen-works", "billing-api", 482],
      ["lumen-works", "web-app", 1207],
      ["lumen-works", "web-app", 479],
      ["harbor-co", "atlas", 475],
      ["harbor-co", "atlas", 5000],
    ] as const) {
      await fetchPrDetail(client, { owner, repo, number });
    }
    expect(seen.length).toBeGreaterThan(5);
    for (const request of seen) {
      if (request.method === "POST") {
        expect(request.path).toBe("/graphql");
        expect(isReadOnlyGraphql(request.graphqlQuery)).toBe(true);
        expect(request.graphqlQuery).not.toMatch(/\bmutation\b/);
      } else {
        expect(request.method).toBe("GET");
      }
    }
  });

  it("has no mutation document and no non-GET REST call in the operation's source", () => {
    const source = readFileSync(
      "src/server/github/operations/pr-detail.ts",
      "utf8",
    );
    expect(source).not.toMatch(/\bmutation\s+\w*\s*[({]/);
    expect(source).not.toMatch(/["'`](?:POST|PUT|PATCH|DELETE) \//);
  });
});
