import { Octokit } from "@octokit/core";
import { getGithubToken, getRuntimeConfig } from "@/lib/env";
import { GITHUB_API_BASE_URL, githubFetch } from "./transport";

// The one GitHub client of the app: Octokit, with its fetch replaced by an adapter that sends
// every request through githubFetch, so the transport stays the only way out (constitution XIV)
// and its "path only" rule still holds. No throttling or retry plugin is installed: a rate limit
// is reported, never retried in a loop (spec FR-026).

type HeaderBag = Record<string, string | number | undefined>;

export type GithubResponse = {
  status: number;
  headers: HeaderBag;
  data: unknown;
};

/** What the operations use; tests can supply their own. */
export interface GithubClient {
  request(
    route: string,
    params?: Record<string, unknown>,
  ): Promise<GithubResponse>;
  graphql(query: string, variables?: Record<string, unknown>): Promise<unknown>;
}

export type GithubClientOptions = {
  token: string;
  baseUrl?: string;
  fetch?: typeof fetch;
};

const REQUEST_TIMEOUT_MS = 20_000;

function requestUrl(input: Parameters<typeof fetch>[0]): URL {
  if (typeof input === "string") return new URL(input);
  if (input instanceof URL) return input;
  return new URL(input.url);
}

/** The fetch given to Octokit: same-origin requests only, forwarded to githubFetch. */
export function createAdapterFetch(
  baseUrl: string,
  send?: typeof fetch,
): typeof fetch {
  const origin = new URL(baseUrl).origin;
  return async (input, init) => {
    const url = requestUrl(input);
    if (url.origin !== origin) {
      throw new Error("Blocked: not a request to the GitHub API base URL.");
    }
    return githubFetch(
      `${url.pathname}${url.search}`,
      {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
      { baseUrl, fetch: send },
    );
  };
}

export function createGithubClient(options: GithubClientOptions): GithubClient {
  const baseUrl = options.baseUrl ?? GITHUB_API_BASE_URL;
  // The token goes only to Octokit's `auth`; it is never read back, logged or returned.
  const octokit = new Octokit({
    auth: options.token,
    baseUrl,
    request: { fetch: createAdapterFetch(baseUrl, options.fetch) },
  });
  return {
    async request(route, params) {
      const response = await octokit.request(route, params);
      return {
        status: response.status,
        headers: response.headers as HeaderBag,
        data: response.data as unknown,
      };
    },
    async graphql(query, variables) {
      return (await octokit.graphql(query, variables)) as unknown;
    },
  };
}

/**
 * A client for the saved token and the loopback-only base URL override, or null when no token
 * is set. This is the only place outside the GitHub module that the token is read; the fetch
 * pipeline and the connection check both get their client here. A `token` that is given instead is
 * one the user has just entered, to be checked before it is saved.
 */
export function getConfiguredClient(
  token = getGithubToken(),
): GithubClient | null {
  if (!token) return null;
  return createGithubClient({
    token,
    baseUrl: getRuntimeConfig().githubApiBaseUrl,
  });
}

/** True when a token is present, without exposing it. */
export function hasGithubToken(): boolean {
  return getGithubToken() !== undefined;
}
