/**
 * The only way this app talks to GitHub (constitution XIV). Holds no operations and no token:
 * authentication is added server-side by the first feature that needs it (constitution XIII).
 */
export const GITHUB_API_BASE_URL = "https://api.github.com";

const GITHUB_API_VERSION = "2022-11-28";

export interface GithubFetchOptions {
  /** Defaults to GITHUB_API_BASE_URL; tests and e2e point it at a local fixture server. */
  baseUrl?: string;
  /** Defaults to the global fetch; Octokit will be given this function as its fetch. */
  fetch?: typeof fetch;
}

export async function githubFetch(
  path: string,
  init: RequestInit = {},
  options: GithubFetchOptions = {},
): Promise<Response> {
  // A path only, so no caller can reach another host through this module.
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error(
      `githubFetch takes a path under the GitHub API base URL, such as "/rate_limit"; got "${path}"`,
    );
  }
  const headers = new Headers(init.headers);
  if (!headers.has("accept"))
    headers.set("accept", "application/vnd.github+json");
  headers.set("x-github-api-version", GITHUB_API_VERSION);
  headers.set("user-agent", "GithubSanctum");
  const send = options.fetch ?? fetch;
  return send(`${options.baseUrl ?? GITHUB_API_BASE_URL}${path}`, {
    ...init,
    headers,
  });
}
