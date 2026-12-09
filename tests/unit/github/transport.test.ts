import { describe, expect, it, vi } from "vitest";
import { GITHUB_API_BASE_URL, githubFetch } from "@/server/github";

function capture() {
  const calls: { url: string; headers: Headers }[] = [];
  const fetchSpy = vi.fn(
    async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers) });
      return new Response("{}", { status: 200 });
    },
  );
  return { calls, fetch: fetchSpy as unknown as typeof fetch };
}

describe("githubFetch transport (contracts/github-transport.md)", () => {
  it("calls the injected fetch with the base URL plus the path and the standard headers", async () => {
    const { calls, fetch } = capture();
    await githubFetch("/rate_limit", undefined, { fetch });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${GITHUB_API_BASE_URL}/rate_limit`);
    expect(calls[0].headers.get("accept")).toBe("application/vnd.github+json");
    expect(calls[0].headers.get("x-github-api-version")).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    expect(calls[0].headers.get("user-agent")).toBe("GithubSanctum");
  });

  it("sends no Authorization header", async () => {
    const { calls, fetch } = capture();
    await githubFetch("/rate_limit", undefined, { fetch });
    expect(calls[0].headers.has("authorization")).toBe(false);
  });

  it("uses an overridden base URL for tests", async () => {
    const { calls, fetch } = capture();
    await githubFetch("/rate_limit", undefined, {
      fetch,
      baseUrl: "http://127.0.0.1:4010",
    });
    expect(calls[0].url).toBe("http://127.0.0.1:4010/rate_limit");
  });

  it.each([
    "https://evil.example/rate_limit",
    "//evil.example/x",
    "rate_limit",
  ])("rejects %s, which is not a path under the base URL", async (path) => {
    const { calls, fetch } = capture();
    await expect(githubFetch(path, undefined, { fetch })).rejects.toThrow(
      /path under the GitHub API/,
    );
    expect(calls).toHaveLength(0);
  });
});
