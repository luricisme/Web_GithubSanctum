import { createGithubClient } from "@/server/github";
import type { Fixture } from "./fixtures";

// A shaped-like-a-token placeholder, so tests can also prove it never leaks.
export const TEST_TOKEN = "ghp_" + "T".repeat(36);

export type SeenRequest = {
  method: string;
  path: string;
  headerNames: string[];
  graphqlQuery?: string;
};

/** A client whose requests are recorded; the answers come from the msw fixtures. */
export function recordingClient() {
  const seen: SeenRequest[] = [];
  const spy: typeof fetch = async (input, init) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    let graphqlQuery: string | undefined;
    if (typeof init?.body === "string") {
      try {
        graphqlQuery = (JSON.parse(init.body) as { query?: string }).query;
      } catch {
        // not JSON
      }
    }
    seen.push({
      method: init?.method ?? "GET",
      path: url.pathname,
      headerNames: [...new Headers(init?.headers).keys()],
      graphqlQuery,
    });
    return fetch(input, init);
  };
  return {
    seen,
    client: createGithubClient({ token: TEST_TOKEN, fetch: spy }),
  };
}

/** A JSON answer for a request, to add on top of the recorded fixtures for one test. */
export function answer(
  request: Fixture["request"],
  body: unknown,
  options: { status?: number; headers?: Record<string, string> } = {},
): Fixture {
  return {
    request,
    response: {
      status: options.status ?? 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        ...options.headers,
      },
      body,
    },
    recordedAt: "2026-12-10",
    note: "inline test fixture",
  };
}

export const graphqlRequest = (
  operation: string,
  variables?: Record<string, unknown>,
): Fixture["request"] => ({
  method: "POST",
  path: "/graphql",
  operation,
  ...(variables ? { variables } : {}),
});
