import { describe, expect, it, vi } from "vitest";
import {
  GithubError,
  createGithubClient,
  fetchInboxPullRequests,
  getViewer,
  listAccessibleRepositories,
} from "@/server/github";
import { createAdapterFetch } from "@/server/github/client";
import {
  classifyResponse,
  retryTime,
  toGithubError,
  toWriteError,
} from "@/server/github/errors";
import { isReadOnlyGraphql } from "../../support/fixtures";
import { useFixtures } from "../../support/msw-server";
import {
  TEST_TOKEN,
  answer,
  graphqlRequest,
  recordingClient,
} from "../../support/github-test-client";

const NOW = new Date("2026-12-10T01:00:00Z");

describe("pr_not_found (feature 004)", () => {
  it("carries only its code and a fixed message", () => {
    const error = new GithubError("pr_not_found");
    expect(error.code).toBe("pr_not_found");
    expect(error.retryAt).toBeUndefined();
    expect(error.message).toBe("GitHub request failed: pr_not_found");
    expect(toGithubError(error, NOW)).toBe(error);
  });
});
describe("classifyResponse (contracts/github-operations.md, Error set)", () => {
  it("401 is token_rejected", () => {
    expect(classifyResponse(401, {}, NOW).code).toBe("token_rejected");
  });

  it("429 is rate_limited with retry-after", () => {
    const error = classifyResponse(429, { "retry-after": "120" }, NOW);
    expect(error.code).toBe("rate_limited");
    expect(error.retryAt?.toISOString()).toBe("2026-12-10T01:02:00.000Z");
  });

  it("403 with no requests left is rate_limited, retrying at the reset time", () => {
    const reset = Math.floor(NOW.getTime() / 1000) + 3600;
    const error = classifyResponse(
      403,
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) },
      NOW,
    );
    expect(error.code).toBe("rate_limited");
    expect(error.retryAt?.getTime()).toBe(reset * 1000);
  });

  it("403 with a retry-after header is rate_limited", () => {
    expect(classifyResponse(403, { "retry-after": "30" }, NOW).code).toBe(
      "rate_limited",
    );
  });

  it("403 with an SSO header is sso_required, and a plain 403 is unknown", () => {
    expect(
      classifyResponse(
        403,
        { "x-github-sso": "required; url=https://x.test" },
        NOW,
      ).code,
    ).toBe("sso_required");
    expect(classifyResponse(403, {}, NOW).code).toBe("unknown");
  });

  it("5xx is github_unavailable and other statuses are unknown", () => {
    expect(classifyResponse(502, {}, NOW).code).toBe("github_unavailable");
    expect(classifyResponse(500, {}, NOW).code).toBe("github_unavailable");
    expect(classifyResponse(404, {}, NOW).code).toBe("unknown");
  });
});

describe("retryTime", () => {
  it("falls back to fifteen minutes when GitHub gives no hint or a past reset", () => {
    expect(retryTime({}, NOW).toISOString()).toBe("2026-12-10T01:15:00.000Z");
    expect(
      retryTime(
        { "x-ratelimit-reset": String(NOW.getTime() / 1000 - 10) },
        NOW,
      ).toISOString(),
    ).toBe("2026-12-10T01:15:00.000Z");
  });
});

describe("toGithubError", () => {
  it("keeps a GithubError, maps a status, a GraphQL rate limit and a network failure", () => {
    const own = new GithubError("sso_required");
    expect(toGithubError(own, NOW)).toBe(own);
    expect(
      toGithubError({ status: 500, response: { headers: {} } }, NOW).code,
    ).toBe("github_unavailable");
    // Octokit reports a request that never completed as status 500 with no response.
    expect(
      toGithubError({ status: 500, cause: new Error("x") }, NOW).code,
    ).toBe("network");
    expect(
      toGithubError({ errors: [{ type: "RATE_LIMITED" }], headers: {} }, NOW)
        .code,
    ).toBe("rate_limited");
    expect(toGithubError({ errors: [{ type: "OTHER" }] }, NOW).code).toBe(
      "unknown",
    );
    expect(toGithubError(new TypeError("fetch failed"), NOW).code).toBe(
      "network",
    );
  });

  it("never copies a message, URL or header into the error", () => {
    const error = toGithubError(
      {
        status: 401,
        response: { headers: {} },
        message: `bad ${TEST_TOKEN} https://api.github.com/user`,
      },
      NOW,
    );
    expect(error.message).not.toContain(TEST_TOKEN);
    expect(error.message).not.toContain("api.github.com");
  });
});

describe("through the client", () => {
  it("raises rate_limited for a 403 on the search, with the reset time", async () => {
    const reset = Math.floor(Date.now() / 1000) + 3600;
    useFixtures([
      answer(
        graphqlRequest("InboxSearch"),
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
    const { client } = recordingClient();
    const error = await fetchInboxPullRequests(client, "octo-dev").catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(GithubError);
    expect(error.code).toBe("rate_limited");
    expect(error.retryAt.getTime()).toBe(reset * 1000);
  });

  it("raises github_unavailable for a 500 and network when the request does not complete", async () => {
    useFixtures([
      answer(
        { method: "GET", path: "/user" },
        { message: "oops" },
        { status: 500 },
      ),
    ]);
    const { client } = recordingClient();
    await expect(getViewer(client)).rejects.toMatchObject({
      code: "github_unavailable",
    });

    const broken = createGithubClient({
      token: TEST_TOKEN,
      fetch: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    await expect(getViewer(broken)).rejects.toMatchObject({ code: "network" });
  });

  it("never lets the token reach an error, a log call or a returned value", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    useFixtures([
      answer({ method: "GET", path: "/user" }, {}, { status: 401 }),
    ]);
    const { client } = recordingClient();
    const failure = await getViewer(client).catch((e) => e);
    const everything = JSON.stringify([
      failure,
      failure.message,
      log.mock.calls,
      error.mock.calls,
    ]);
    expect(everything).not.toContain(TEST_TOKEN);

    useFixtures([]);
    const ok = recordingClient();
    const viewer = await getViewer(ok.client);
    expect(JSON.stringify(viewer)).not.toContain(TEST_TOKEN);
    log.mockRestore();
    error.mockRestore();
  });
});

describe("read-only guarantee (spec SC-004)", () => {
  it("sends only GET requests and read-only GraphQL queries, with allowed headers", async () => {
    const { client, seen } = recordingClient();
    await getViewer(client);
    await listAccessibleRepositories(client);
    await fetchInboxPullRequests(client, "octo-dev");
    expect(seen.length).toBeGreaterThan(5);
    for (const request of seen) {
      if (request.method === "GET") continue;
      expect(request.method).toBe("POST");
      expect(request.path).toBe("/graphql");
      expect(isReadOnlyGraphql(request.graphqlQuery)).toBe(true);
    }
    const allowed = new Set([
      "authorization",
      "accept",
      "content-type",
      "user-agent",
      "x-github-api-version",
    ]);
    for (const request of seen) {
      for (const name of request.headerNames) {
        expect(allowed.has(name), `unexpected header ${name}`).toBe(true);
      }
    }
  });

  it("recognises mutations and subscriptions as not read-only", () => {
    expect(isReadOnlyGraphql("query A { x }")).toBe(true);
    expect(isReadOnlyGraphql("  query A { x }")).toBe(true);
    expect(isReadOnlyGraphql("mutation A { x }")).toBe(false);
    expect(isReadOnlyGraphql("subscription A { x }")).toBe(false);
    expect(isReadOnlyGraphql(undefined)).toBe(false);
  });
});

describe("transport adapter", () => {
  it("refuses a request to any origin other than the base URL", async () => {
    const send = vi.fn();
    const adapter = createAdapterFetch("http://127.0.0.1:4010", send as never);
    await expect(adapter("https://evil.example/x")).rejects.toThrow(/Blocked/);
    expect(send).not.toHaveBeenCalled();
  });

  it("forwards a same-origin request through githubFetch with a timeout signal", async () => {
    const send = vi.fn(async () => new Response("{}"));
    const adapter = createAdapterFetch("http://127.0.0.1:4010", send as never);
    await adapter("http://127.0.0.1:4010/user?x=1");
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:4010/user?x=1");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("toWriteError (feature 007, contracts/github-review-operations.md)", () => {
  const withStatus = (
    status: number,
    headers: Record<string, string> = {},
  ) => ({
    status,
    message: "GitHub's own text, a URL https://x.test and a token ghp_secret",
    response: { headers },
  });

  it.each([
    [401, {}, "token_rejected"],
    [404, {}, "pr_not_found"],
    [422, {}, "review_rejected"],
    [403, { "x-github-sso": "required; url=https://x.test" }, "sso_required"],
    [403, { "x-ratelimit-remaining": "0" }, "rate_limited"],
    [429, { "retry-after": "30" }, "rate_limited"],
    [403, {}, "access_denied"],
    [502, {}, "github_unavailable"],
  ])("maps %s %j to %s", (status, headers, code) => {
    const error = toWriteError(withStatus(status, headers), NOW);
    expect(error.code).toBe(code);
  });

  it("keeps the retry time of a rate limit", () => {
    const error = toWriteError(withStatus(429, { "retry-after": "30" }), NOW);
    expect(error.retryAt?.toISOString()).toBe("2026-12-10T01:00:30.000Z");
  });

  it("calls a write that never got an answer outcome_unknown, not network", () => {
    expect(toWriteError(new Error("socket hang up"), NOW).code).toBe(
      "outcome_unknown",
    );
    // Octokit reports a request that never completed as status 500 with no response.
    expect(toWriteError({ status: 500 }, NOW).code).toBe("outcome_unknown");
    expect(toGithubError(new Error("socket hang up"), NOW).code).toBe(
      "network",
    );
  });

  it("keeps a GithubError as it is and never copies GitHub's text, URL or a token", () => {
    const kept = new GithubError("review_rejected");
    expect(toWriteError(kept, NOW)).toBe(kept);
    for (const status of [401, 403, 404, 422, 500]) {
      const error = toWriteError(withStatus(status), NOW);
      expect(error.message).toBe(`GitHub request failed: ${error.code}`);
      expect(JSON.stringify(error)).not.toMatch(/ghp_|x\.test/);
    }
  });
});
