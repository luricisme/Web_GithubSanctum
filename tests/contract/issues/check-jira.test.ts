import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { checkJira } from "@/server/issues";
import {
  fixtureCredentials,
  startJiraFixtureServer,
  type JiraFixtureServer,
} from "../../support/jira-fixture-server";

// The Setup row of feature 011 against the hand-written Jira fixtures (constitution XIV).
let server: JiraFixtureServer;
beforeAll(async () => {
  server = await startJiraFixtureServer();
});
afterAll(() => server.close());
afterEach(() => {
  server.mode = "ok";
  server.requests.length = 0;
  vi.unstubAllEnvs();
});

const deps = () => ({ credentials: fixtureCredentials(server.url) });

describe("checkJira", () => {
  it("is connected, with and without Zephyr values", async () => {
    vi.stubEnv("ZEPHYR_ACCESS_KEY", "");
    vi.stubEnv("ZEPHYR_SECRET_KEY", "");
    expect(await checkJira(deps())).toEqual({
      kind: "connected",
      displayName: "Test Reviewer",
      zephyr: "not_configured",
    });
    vi.stubEnv("ZEPHYR_ACCESS_KEY", "ak");
    vi.stubEnv("ZEPHYR_SECRET_KEY", "sk");
    vi.stubEnv("ZEPHYR_BASE_URL", "https://zephyr.example.invalid");
    expect(await checkJira(deps())).toMatchObject({ zephyr: "ready" });
  });

  it("makes one GET to /rest/api/2/myself with a Basic header and nothing secret in the URL", async () => {
    await checkJira(deps());
    expect(server.requests).toEqual([
      {
        method: "GET",
        path: "/rest/api/2/myself",
        query: {},
        authorization: "Basic ***",
      },
    ]);
  });

  it("is rejected on 401 and unreachable on a 500 or a closed port", async () => {
    server.mode = "unauthorized";
    expect(await checkJira(deps())).toEqual({ kind: "rejected" });
    server.mode = "error";
    expect(await checkJira(deps())).toEqual({ kind: "unreachable" });
    expect(
      await checkJira({
        credentials: fixtureCredentials("http://127.0.0.1:1"),
      }),
    ).toEqual({ kind: "unreachable" });
  });

  it("is not configured, with the names, and makes no request", async () => {
    for (const name of [
      "JIRA_BASE_URL",
      "JIRA_EMAIL",
      "JIRA_API_TOKEN",
      "EMAIL",
      "API_TOKEN",
    ])
      vi.stubEnv(name, "");
    expect(await checkJira()).toEqual({
      kind: "not_configured",
      missing: ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"],
    });
    expect(server.requests).toHaveLength(0);
  });

  it("never puts the credential in the output of the test", async () => {
    const spy = vi.spyOn(console, "log");
    const err = vi.spyOn(console, "error");
    server.mode = "unauthorized";
    await checkJira(deps());
    const text = JSON.stringify([...spy.mock.calls, ...err.mock.calls]);
    expect(text).not.toContain("fixture-token-not-a-secret");
    spy.mockRestore();
    err.mockRestore();
  });
});
