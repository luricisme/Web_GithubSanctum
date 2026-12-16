import { readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";

// A small local stand-in for Jira and Zephyr, for the contract tests of src/server/issues/ (feature 011).
// It serves the hand-written JSON files of tests/fixtures/issues/ by method, path and query, refuses
// anything that is not a GET (and records it), logs every request with the authorization header masked,
// and can be switched into `unauthorized` (every request 401), `error` (every request 500) or slow paths.

export type JiraFixtureMode = "ok" | "unauthorized" | "error";

export type LoggedJiraRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  /** `Basic ***`, never the credential. */
  authorization: string | null;
};

type FixtureFile = {
  request: { method: string; path: string; query?: Record<string, string> };
  response: { status: number; body?: unknown };
};

const DIR = join(process.cwd(), "tests/fixtures/issues");

function loadFixtures(): FixtureFile[] {
  return readdirSync(DIR)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(DIR, name), "utf8")));
}

export type JiraFixtureServer = {
  url: string;
  requests: LoggedJiraRequest[];
  mode: JiraFixtureMode;
  /** Delay every request whose path matches, in milliseconds. */
  delays: { match: RegExp; ms: number }[];
  /** A test's own answer for a request, tried before the fixture files; undefined falls through to them. */
  custom:
    | ((request: {
        path: string;
        query: Record<string, string>;
      }) => { status: number; body: unknown } | undefined)
    | null;
  close(): Promise<void>;
};

export async function startJiraFixtureServer(): Promise<JiraFixtureServer> {
  const fixtures = loadFixtures();
  const requests: LoggedJiraRequest[] = [];
  const state = {
    mode: "ok" as JiraFixtureMode,
    delays: [] as { match: RegExp; ms: number }[],
    custom: null as JiraFixtureServer["custom"],
  };

  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const query = Object.fromEntries(url.searchParams.entries());
    const header = req.headers.authorization;
    requests.push({
      method: req.method ?? "",
      path: url.pathname,
      query,
      authorization: header ? `${header.split(" ")[0]} ***` : null,
    });
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body ?? {}));
    };
    const delay = state.delays.find((d) => d.match.test(url.pathname))?.ms ?? 0;
    setTimeout(() => {
      if (req.method !== "GET") return send(405, { error: "read only" });
      if (state.mode === "unauthorized") return send(401, {});
      if (state.mode === "error") return send(500, {});
      const own = state.custom?.({ path: url.pathname, query });
      if (own) return send(own.status, own.body);
      const hit = fixtures.find(
        (f) =>
          f.request.method === "GET" &&
          f.request.path === url.pathname &&
          Object.entries(f.request.query ?? {}).every(
            ([k, v]) => query[k] === v,
          ),
      );
      if (hit) return send(hit.response.status, hit.response.body);
      return send(404, { errorMessages: ["not found"] });
    }, delay);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    get mode() {
      return state.mode;
    },
    set mode(value: JiraFixtureMode) {
      state.mode = value;
    },
    delays: state.delays,
    get custom() {
      return state.custom;
    },
    set custom(value: JiraFixtureServer["custom"]) {
      state.custom = value;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export const fixtureCredentials = (url: string) => ({
  baseUrl: url,
  email: "reviewer@example.invalid",
  apiToken: "fixture-token-not-a-secret",
  usedNames: ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"],
});
