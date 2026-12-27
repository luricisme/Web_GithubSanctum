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
// fixtures as the unit tests, refuses anything that is not a read (except the two review writes of feature 007), and has a control endpoint so
// tests can make GitHub misbehave. The control endpoint exists only here, never on the app.

export type FixtureMode =
  | "ok"
  | "unauthorized"
  | "missing_scope"
  | "extra_scope"
  | "sso_partial"
  | "rate_limited"
  | "server_error"
  // Feature 007: how the review routes misbehave. `review_422` refuses the review; `review_drop` cuts the
  // connection before GitHub takes it; `review_drop_taken` cuts it after GitHub took the review.
  | "review_422"
  | "review_drop"
  | "review_drop_taken";

export const FIXTURE_MODES: FixtureMode[] = [
  "ok",
  "unauthorized",
  "missing_scope",
  "extra_scope",
  "sso_partial",
  "rate_limited",
  "server_error",
  "review_422",
  "review_drop",
  "review_drop_taken",
];

export type LoggedRequest = {
  method: string;
  path: string;
  /** The JSON body of a review write, so a test can check exactly what was sent. */
  body?: unknown;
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
  // Reviews created through the fixture, by `owner/repo#number`, so a later read of "my reviews" sees them.
  type StoredReview = {
    id: number;
    state: string;
    commit_id: string;
    submitted_at: string | null;
    comments: number;
    body: string;
  };
  let reviews = new Map<string, StoredReview[]>();
  let nextReviewId = 9001;
  // My pending review on a PR (set by a test through /__control), with its comments as the REST API gives them.
  type PendingFixture = {
    id: number;
    body: string;
    comments: Record<string, unknown>[];
  };
  let pendingReviews = new Map<string, PendingFixture>();
  // What `compare` answers for the range from my last review's commit to the head (US5).
  let compareStatus: "ahead" | "diverged" | "gone" = "ahead";
  // Feature 009: the three writes of the resolve flow (thread reply, resolve, PR comment) are answered here and
  // recorded with their variables, so a test can read exactly what was sent. `writeMode` makes them fail.
  type WriteMode = "ok" | "reply_403" | "reply_drop";
  let writeMode: WriteMode = "ok";
  let writes: { operation: string; variables: Record<string, unknown> }[] = [];
  let nextWriteId = 1;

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
      if (url.pathname === "/__writes" && request.method === "GET") {
        return send(200, writes);
      }
      if (url.pathname === "/__control" && request.method === "POST") {
        const {
          mode: nextMode,
          variant: nextVariant,
          pending,
          prior,
          compare,
          writeMode: nextWriteMode,
        } = JSON.parse(await readBody(request)) as {
          writeMode?: WriteMode;
          mode?: string;
          variant?: string;
          pending?: { key: string; review: PendingFixture | null };
          // A review of mine that was already submitted, on an earlier commit (US5).
          prior?: { key: string; commit_id: string };
          compare?: "ahead" | "diverged" | "gone";
        };
        if (compare !== undefined) compareStatus = compare;
        if (nextWriteMode !== undefined) writeMode = nextWriteMode;
        if (prior !== undefined)
          reviews.set(prior.key, [
            ...(reviews.get(prior.key) ?? []),
            {
              id: nextReviewId++,
              state: "COMMENTED",
              commit_id: prior.commit_id,
              submitted_at: "2026-12-10T10:00:00Z",
              comments: 0,
              body: "",
            },
          ]);
        if (pending !== undefined) {
          if (pending.review) pendingReviews.set(pending.key, pending.review);
          else pendingReviews.delete(pending.key);
        }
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
        reviews = new Map();
        pendingReviews = new Map();
        compareStatus = "ahead";
        nextReviewId = 9001;
        writeMode = "ok";
        writes = [];
        nextWriteId = 1;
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

      // Feature 007: the review routes. A review is created by ONE POST and a pending review of mine is
      // deleted by ONE DELETE; reads of my reviews answer from what was created here. Everything else
      // that is not a read is still refused below.
      const cmp = /^\/repos\/([^/]+)\/([^/]+)\/compare\/(.+)$/.exec(
        url.pathname,
      );
      if (cmp && request.method === "GET") {
        log.push({ method: "GET", path: url.pathname, variant });
        if (compareStatus === "gone")
          return send(404, { message: "Not Found" });
        return send(200, { status: compareStatus });
      }
      const route =
        /^\/repos\/([^/]+)\/([^/]+)\/pulls\/(\d+)\/reviews(?:\/(\d+)(\/comments)?)?$/.exec(
          url.pathname,
        );
      if (route) {
        const [, owner, name, number, id, comments] = route;
        const key = `${owner}/${name}#${number}`;
        const list = reviews.get(key) ?? [];
        const isWrite =
          (request.method === "POST" && !id) ||
          (request.method === "DELETE" && !!id && !comments);
        if (isWrite || request.method === "GET") {
          const raw =
            isWrite && request.method === "POST" ? await readBody(request) : "";
          let sent: unknown;
          try {
            sent = raw ? JSON.parse(raw) : undefined;
          } catch {
            return send(400, { message: "invalid body" });
          }
          log.push({
            method: request.method ?? "GET",
            path: url.pathname,
            variant,
            ...(isWrite ? { body: sent } : {}),
          });
          if (mode === "unauthorized")
            return send(401, { message: "Bad credentials" });
          if (mode === "rate_limited") {
            const reset = Math.floor(Date.now() / 1000) + 3600;
            return send(
              403,
              { message: "API rate limit exceeded" },
              {
                "x-ratelimit-remaining": "0",
                "x-ratelimit-reset": String(reset),
              },
            );
          }
          if (request.method === "POST") {
            if (mode === "review_422")
              return send(422, { message: "Unprocessable Entity" });
            const body = sent as
              | { commit_id?: string; body?: string; comments?: unknown[] }
              | undefined;
            const stored: StoredReview = {
              id: nextReviewId++,
              state: "COMMENTED",
              commit_id: body?.commit_id ?? "",
              submitted_at: new Date().toISOString(),
              comments: body?.comments?.length ?? 0,
              body: body?.body ?? "",
            };
            if (mode === "review_drop") return void request.socket.destroy();
            reviews.set(key, [...list, stored]);
            if (mode === "review_drop_taken")
              return void request.socket.destroy();
            return send(200, {
              id: stored.id,
              html_url: `https://github.com/${owner}/${name}/pull/${number}#pullrequestreview-${stored.id}`,
              state: stored.state,
            });
          }
          if (request.method === "DELETE") {
            reviews.set(
              key,
              list.filter((r) => r.id !== Number(id)),
            );
            if (pendingReviews.get(key)?.id === Number(id))
              pendingReviews.delete(key);
            return send(200, {});
          }
          const pendingHere = pendingReviews.get(key);
          if (comments) {
            if (pendingHere && pendingHere.id === Number(id))
              return send(200, pendingHere.comments);
            const found = list.find((r) => r.id === Number(id));
            return send(
              200,
              Array.from({ length: found?.comments ?? 0 }, (_, i) => ({
                id: i + 1,
              })),
            );
          }
          const own = {
            user: { login: "alex-rivera" },
          };
          return send(200, [
            ...(pendingHere
              ? [
                  {
                    id: pendingHere.id,
                    ...own,
                    state: "PENDING",
                    submitted_at: null,
                    commit_id: null,
                    body: pendingHere.body,
                    html_url: `https://github.com/${owner}/${name}/pull/${number}#pullrequestreview-${pendingHere.id}`,
                  },
                ]
              : []),
            ...list.map((r) => ({
              id: r.id,
              user: { login: "alex-rivera" },
              state: r.state,
              submitted_at: r.submitted_at,
              commit_id: r.commit_id,
              body: r.body,
              html_url: `https://github.com/${owner}/${name}/pull/${number}#pullrequestreview-${r.id}`,
            })),
          ]);
        }
      }

      // Feature 009: the writes of the resolve flow. Anything else that is not a read is still refused below.
      const WRITE_OPS = ["ReplyToThread", "ResolveThread", "AddPrComment"];
      const operation = incoming.graphql?.operationName ?? "";
      if (
        incoming.method === "POST" &&
        url.pathname === "/graphql" &&
        WRITE_OPS.includes(operation)
      ) {
        const variables = incoming.graphql?.variables ?? {};
        writes.push({ operation, variables });
        log.push({
          method: incoming.method,
          path: incoming.path,
          operation,
          variant,
        });
        if (writeMode === "reply_drop" && operation === "ReplyToThread") {
          request.socket.destroy();
          return;
        }
        if (writeMode === "reply_403" && operation === "ReplyToThread")
          return send(403, {
            message: "Resource not accessible by integration",
          });
        const n = nextWriteId++;
        const link = "https://github.com/lumen-works/billing-api/pull/482";
        if (operation === "ReplyToThread")
          return send(200, {
            data: {
              addPullRequestReviewThreadReply: {
                comment: {
                  id: `PRRC_fixture_${n}`,
                  url: `${link}#discussion_r${n}`,
                },
              },
            },
          });
        if (operation === "ResolveThread")
          return send(200, {
            data: {
              resolveReviewThread: {
                thread: { id: String(variables.threadId), isResolved: true },
              },
            },
          });
        return send(200, {
          data: {
            addComment: {
              commentEdge: {
                node: {
                  id: `IC_fixture_${n}`,
                  url: `${link}#issuecomment-${n}`,
                },
              },
            },
          },
        });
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
