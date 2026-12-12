import { createServer, type IncomingMessage, type Server } from "node:http";
import {
  describeRequest,
  isReadOnlyGraphql,
  matchFixture,
  parseGraphqlBody,
  type Fixture,
  type FixtureVariant,
  type IncomingRequest,
} from "./fixtures";

// A small local stand-in for the GitHub API, used by the fixture stack for the end-to-end tests
// (specs/003-github-connection-inbox/contracts/ci-checks.md). It answers the same kind of recorded
// fixtures as the unit tests, refuses anything that is not a read, and has a control endpoint so
// tests can make GitHub misbehave. The control endpoint exists only here, never on the app.

export type FixtureMode =
  | "ok"
  | "unauthorized"
  | "missing_scope"
  | "extra_scope"
  | "sso_partial"
  | "rate_limited"
  | "server_error";

export const FIXTURE_MODES: FixtureMode[] = [
  "ok",
  "unauthorized",
  "missing_scope",
  "extra_scope",
  "sso_partial",
  "rate_limited",
  "server_error",
];

export type LoggedRequest = {
  method: string;
  path: string;
  operation?: string;
  blocked?: boolean;
  variant?: FixtureVariant;
};

export type FixtureServer = {
  server: Server;
  port: number;
  close(): Promise<void>;
};

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

export function startFixtureServer(options: {
  port: number;
  fixtures: Fixture[];
  /**
   * Called by POST /__reset after the log and mode are cleared (the stack re-seeds the database;
   * with `?empty=1` it only clears it, so a test can start from a stack that never fetched).
   */
  onReset?: (options: { empty: boolean }) => Promise<void>;
  /**
   * Called by POST /__action {"name": ..., ...} for a change to the stack's own database that a
   * test needs and the app has no way to make (for example moving an open baseline back in time,
   * because the fixture clock is fixed). The test-support endpoint, never reached by the app.
   */
  onAction?: (action: {
    name: string;
    [key: string]: unknown;
  }) => Promise<void>;
}): Promise<FixtureServer> {
  let mode: FixtureMode = "ok";
  let variant: FixtureVariant = "plain";
  let log: LoggedRequest[] = [];

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const send = (
      status: number,
      body: unknown,
      headers: Record<string, string> = {},
    ) => {
      response.writeHead(status, { ...JSON_HEADERS, ...headers });
      response.end(body === undefined ? undefined : JSON.stringify(body));
    };

    try {
      // Control endpoints (never reached by the app).
      if (url.pathname === "/__log" && request.method === "GET") {
        return send(200, log);
      }
      if (url.pathname === "/__control" && request.method === "POST") {
        const { mode: nextMode, variant: nextVariant } = JSON.parse(
          await readBody(request),
        ) as { mode?: string; variant?: string };
        if (nextVariant !== undefined) {
          if (nextVariant !== "plain" && nextVariant !== "later") {
            return send(400, { message: "unknown variant" });
          }
          variant = nextVariant;
        }
        if (nextMode !== undefined) {
          if (!FIXTURE_MODES.includes(nextMode as FixtureMode)) {
            return send(400, { message: "unknown mode" });
          }
          mode = nextMode as FixtureMode;
        }
        return send(200, { mode, variant });
      }
      if (url.pathname === "/__action" && request.method === "POST") {
        const action = JSON.parse(await readBody(request)) as {
          name?: string;
          [key: string]: unknown;
        };
        if (typeof action.name !== "string" || !options.onAction) {
          return send(400, { message: "unknown action" });
        }
        await options.onAction({ ...action, name: action.name });
        return send(200, { ok: true });
      }
      if (url.pathname === "/__reset" && request.method === "POST") {
        mode = "ok";
        variant = "plain";
        log = [];
        await options.onReset?.({
          empty: url.searchParams.get("empty") === "1",
        });
        return send(200, { mode, variant });
      }

      const incoming: IncomingRequest = {
        method: request.method ?? "GET",
        path: url.pathname,
        search: url.searchParams,
      };
      if (incoming.method === "POST" && url.pathname === "/graphql") {
        const raw = await readBody(request);
        try {
          incoming.graphql = parseGraphqlBody(JSON.parse(raw));
        } catch {
          return send(400, { message: "invalid body" });
        }
      }

      // Read-only guard (spec SC-004): only GET, and POST /graphql with a `query`.
      const readOnly =
        incoming.method === "GET" ||
        (incoming.method === "POST" &&
          url.pathname === "/graphql" &&
          isReadOnlyGraphql(incoming.graphql?.query));
      const entry: LoggedRequest = {
        method: incoming.method,
        path: incoming.path,
        operation: incoming.graphql?.operationName,
        variant,
      };
      if (!readOnly) {
        log.push({ ...entry, blocked: true });
        return send(405, { message: "the fixture server only answers reads" });
      }
      log.push(entry);

      if (mode === "unauthorized") {
        return send(401, { message: "Bad credentials" });
      }
      if (mode === "rate_limited") {
        const reset = Math.floor(Date.now() / 1000) + 3600;
        return send(
          403,
          { message: "API rate limit exceeded" },
          { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) },
        );
      }
      if (mode === "server_error") {
        return send(500, { message: "Server Error" });
      }

      const fixture = matchFixture(options.fixtures, incoming, variant);
      if (!fixture) {
        return send(500, {
          message: `No recorded fixture for ${describeRequest(incoming)}.`,
        });
      }
      const headers = { ...fixture.response.headers };

      if (incoming.path === "/user" && mode === "missing_scope") {
        headers["x-oauth-scopes"] = "repo";
      }
      if (incoming.path === "/user" && mode === "extra_scope") {
        headers["x-oauth-scopes"] = "read:org, repo, gist, workflow";
      }
      let body = fixture.response.body;
      if (mode === "sso_partial") {
        if (incoming.path === "/user/repos") {
          headers["x-github-sso"] = "partial-results; organizations=1001";
        }
        if (
          (incoming.graphql?.operationName === "InboxSearch" ||
            incoming.graphql?.operationName === "PrDetail") &&
          body &&
          typeof body === "object"
        ) {
          headers["x-github-sso"] = "partial-results; organizations=1001";
          body = {
            ...(body as object),
            errors: [
              { type: "FORBIDDEN", message: "Resource protected by SAML" },
            ],
          };
        }
      }
      return send(fixture.response.status, body, headers);
    } catch {
      return send(500, { message: "fixture server error" });
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, "127.0.0.1", () => {
      resolve({
        server,
        port: options.port,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          }),
      });
    });
  });
}
