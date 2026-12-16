/**
 * Vitest setup for the unit project: replays recorded GitHub fixtures and blocks every other
 * request (FR-010, SC-005). An unmatched request answers 500 with the message below and fails
 * the test in afterEach, even if the code under test swallows the error response.
 */
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";
import { GITHUB_API_BASE_URL } from "@/server/github";
import {
  describeRequest,
  loadFixtures,
  matchFixture,
  parseGraphqlBody,
  type Fixture,
  type IncomingRequest,
} from "./fixtures";

const unhandled: string[] = [];

/** Returns and clears the unhandled-request messages, for tests that expect one. */
export function takeUnhandled(): string[] {
  return unhandled.splice(0);
}

const fixtures = loadFixtures();

// Fixtures a single test adds on top of the recorded ones (for example a rate-limited answer);
// they win over the recorded files and are cleared after each test.
let overrides: Fixture[] = [];

/** Answers matching requests with these fixtures for the rest of the current test. */
export function useFixtures(list: Fixture[]): void {
  overrides = list;
}

const handlers = [
  http.all(`${GITHUB_API_BASE_URL}/*`, async ({ request }) => {
    const url = new URL(request.url);
    const incoming: IncomingRequest = {
      method: request.method,
      path: url.pathname,
      search: url.searchParams,
    };
    if (request.method === "POST" && url.pathname === "/graphql") {
      try {
        incoming.graphql = parseGraphqlBody(await request.clone().json());
      } catch {
        // not JSON: matches only a fixture that names no operation
      }
    }
    const fixture =
      matchFixture(overrides, incoming) ?? matchFixture(fixtures, incoming);
    if (!fixture) {
      // Answer 500 and record the message: it fails the test in afterEach even if the code under
      // test swallows the error response.
      const message = `No recorded fixture for ${describeRequest(incoming)}. Record one (see tests/fixtures/github/README.md).`;
      unhandled.push(message);
      return new HttpResponse(message, { status: 500 });
    }
    const { status, headers, body } = fixture.response;
    return body === undefined
      ? new HttpResponse(null, { status, headers })
      : new HttpResponse(JSON.stringify(body), { status, headers });
  }),
];

const server = setupServer(...handlers);
const githubOrigin = new URL(GITHUB_API_BASE_URL).origin;

beforeAll(() => {
  server.listen({
    onUnhandledFrame({ frame, defaults }) {
      const request = (frame.data as { request?: Request }).request;
      if (!request) return defaults.error();
      const url = new URL(request.url);
      // Feature 011: a test may start its own loopback fixture server (tests/support/jira-fixture-server.ts);
      // nothing that leaves the machine is let through.
      if (url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port)
        return;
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
  overrides = [];
  const messages = takeUnhandled();
  if (messages.length) throw new Error(messages.join("\n"));
});

afterAll(() => {
  server.close();
});
