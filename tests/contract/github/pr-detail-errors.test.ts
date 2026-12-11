import { describe, expect, it } from "vitest";
import { GithubError, fetchPrDetail } from "@/server/github";
import { detailFixture, prNode } from "../../support/build-pr-fixtures";
import { useFixtures } from "../../support/msw-server";
import {
  TEST_TOKEN,
  answer,
  graphqlRequest,
  recordingClient,
} from "../../support/github-test-client";

// Every failure of the PR detail operation becomes one code and nothing else
// (contracts/github-operations.md, "Contract tests" 5).

const ref = { owner: "lumen-works", repo: "billing-api", number: 482 };

async function failure(): Promise<GithubError> {
  const { client } = recordingClient();
  const error = await fetchPrDetail(client, ref).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(GithubError);
  return error as GithubError;
}

describe("pr_not_found", () => {
  it("is raised for a null pull request with a NOT_FOUND error (recorded F5)", async () => {
    const { client } = recordingClient();
    const error = await fetchPrDetail(client, {
      owner: "harbor-co",
      repo: "atlas",
      number: 9999,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GithubError);
    expect((error as GithubError).code).toBe("pr_not_found");
  });

  it("is raised for a null pull request even when GitHub sends no error", async () => {
    useFixtures([detailFixture("lumen-works", "billing-api", 482, null)]);
    expect((await failure()).code).toBe("pr_not_found");
  });

  it("is raised for an invalid reference before any request is sent", async () => {
    const { client, seen } = recordingClient();
    for (const bad of [
      { owner: "", repo: "r", number: 1 },
      { owner: "o", repo: "..", number: 1 },
      { owner: "o", repo: "r", number: 0 },
      { owner: "o", repo: "r", number: 1.5 },
      { owner: "o/x", repo: "r", number: 1 },
    ]) {
      const error = await fetchPrDetail(client, bad).catch((e: unknown) => e);
      expect((error as GithubError).code).toBe("pr_not_found");
    }
    expect(seen).toHaveLength(0);
  });
});

describe("other failures", () => {
  it("rate_limited with the retry-after time", async () => {
    useFixtures([
      answer(
        graphqlRequest("PrDetail"),
        { message: "secondary rate limit" },
        { status: 403, headers: { "retry-after": "90" } },
      ),
    ]);
    const error = await failure();
    expect(error.code).toBe("rate_limited");
    expect(error.retryAt!.getTime()).toBeGreaterThan(Date.now() + 60_000);
  });

  it("rate_limited with the reset time when there is no retry-after", async () => {
    const reset = Math.floor(Date.now() / 1000) + 3600;
    useFixtures([
      answer(
        graphqlRequest("PrDetail"),
        { message: "API rate limit exceeded" },
        {
          status: 403,
          headers: {
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": String(reset),
          },
        },
      ),
    ]);
    const error = await failure();
    expect(error.code).toBe("rate_limited");
    expect(error.retryAt!.getTime()).toBe(reset * 1000);
  });

  it("rate_limited when GraphQL says so in an error", async () => {
    useFixtures([
      answer(graphqlRequest("PrDetail"), {
        data: null,
        errors: [{ type: "RATE_LIMITED", message: "limit" }],
      }),
    ]);
    expect((await failure()).code).toBe("rate_limited");
  });

  it("token_rejected for a 401", async () => {
    useFixtures([
      answer(
        graphqlRequest("PrDetail"),
        { message: "Bad credentials" },
        { status: 401 },
      ),
    ]);
    expect((await failure()).code).toBe("token_rejected");
  });

  it("github_unavailable for a 500", async () => {
    useFixtures([
      answer(graphqlRequest("PrDetail"), { message: "oops" }, { status: 500 }),
    ]);
    expect((await failure()).code).toBe("github_unavailable");
  });

  it("unknown when the answer has an unexpected shape", async () => {
    useFixtures([
      answer(graphqlRequest("PrDetail"), {
        data: {
          repository: { pullRequest: { id: 7 } },
          viewer: { login: "x" },
        },
      }),
    ]);
    expect((await failure()).code).toBe("unknown");
  });

  it("network when the request never completes", async () => {
    const { createGithubClient } = await import("@/server/github");
    const broken = createGithubClient({
      token: TEST_TOKEN,
      fetch: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    const error = await fetchPrDetail(broken, ref).catch((e: unknown) => e);
    expect((error as GithubError).code).toBe("network");
  });

  it("returns what it has, with partial, when SSO hides part of the data", async () => {
    useFixtures([
      answer(
        graphqlRequest("PrDetail"),
        {
          data: {
            repository: {
              pullRequest: prNode({
                id: "PR_sso",
                number: 482,
                title: "x",
                owner: "lumen-works",
                repo: "billing-api",
                author: "alex-rivera",
                timeline: [],
                threads: [],
              }),
            },
            viewer: { login: "alex-rivera" },
          },
          errors: [
            { type: "FORBIDDEN", message: "Resource protected by SAML" },
          ],
        },
        { headers: { "x-github-sso": "partial-results; organizations=1001" } },
      ),
      answer(
        {
          method: "GET",
          path: "/repos/lumen-works/billing-api/pulls/482/files",
        },
        [],
      ),
    ]);
    const { client } = recordingClient();
    const result = await fetchPrDetail(client, ref);
    expect(result.kind).toBe("open");
    if (result.kind === "open")
      expect(result.partial).toContain("sso_required");
  });

  it("never puts a message, URL, header or token into the error", async () => {
    useFixtures([
      answer(
        graphqlRequest("PrDetail"),
        { message: `bad ${TEST_TOKEN} https://api.github.com/graphql` },
        { status: 401 },
      ),
    ]);
    const error = await failure();
    expect(error.message).toBe("GitHub request failed: token_rejected");
    expect(JSON.stringify(error)).not.toContain(TEST_TOKEN);
    expect(error.message).not.toContain("api.github.com");
  });
});
