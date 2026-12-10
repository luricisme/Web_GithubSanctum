/**
 * Vitest setup for the unit project: replays recorded GitHub fixtures and blocks every other
 * request (FR-010, SC-005). An unmatched request answers 500 with the message below and fails
 * the test in afterEach, even if the code under test swallows the error response.
 */
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";
import { GITHUB_API_BASE_URL } from "@/server/github";
import { loadFixtures } from "./fixtures";

const unhandled: string[] = [];

/** Returns and clears the unhandled-request messages, for tests that expect one. */
export function takeUnhandled(): string[] {
  return unhandled.splice(0);
}

const handlers = loadFixtures().map((fixture) => {
  const method = fixture.request.method.toLowerCase() as
    "get" | "post" | "put" | "patch" | "delete";
  const { status, headers, body } = fixture.response;
  return http[method](`${GITHUB_API_BASE_URL}${fixture.request.path}`, () =>
    body === undefined
      ? new HttpResponse(null, { status, headers })
      : new HttpResponse(JSON.stringify(body), { status, headers }),
  );
});

const server = setupServer(...handlers);
const githubOrigin = new URL(GITHUB_API_BASE_URL).origin;

beforeAll(() => {
  server.listen({
    onUnhandledFrame({ frame, defaults }) {
      const request = (frame.data as { request?: Request }).request;
      if (!request) return defaults.error();
      const url = new URL(request.url);
      const message =
        url.origin === githubOrigin
          ? `No recorded fixture for ${request.method} ${url.pathname}${url.search}. Record one (see tests/fixtures/github/README.md).`
          : `Blocked request to ${url.origin}${url.pathname}: unit tests run offline and only recorded GitHub fixtures are served.`;
      unhandled.push(message);
      throw new Error(message);
    },
  });
});

afterEach(() => {
  server.resetHandlers();
  const messages = takeUnhandled();
  if (messages.length) throw new Error(messages.join("\n"));
});

afterAll(() => {
  server.close();
});
