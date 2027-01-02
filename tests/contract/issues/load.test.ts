import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { FoundKey } from "@/lib/issues/schema";
import { fetchLinkedIssues } from "@/server/issues";
import {
  fixtureCredentials,
  startJiraFixtureServer,
  type JiraFixtureServer,
} from "../../support/jira-fixture-server";

// The issues stage against the hand-written Jira fixtures (constitution XIV), invented keys only.
let server: JiraFixtureServer;
beforeAll(async () => {
  server = await startJiraFixtureServer();
  vi.stubEnv("ZEPHYR_ACCESS_KEY", "");
  vi.stubEnv("ZEPHYR_SECRET_KEY", "");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await server.close();
});
afterEach(() => {
  server.mode = "ok";
  server.requests.length = 0;
  server.delays.length = 0;
  server.custom = null;
});

const deps = () => ({ credentials: fixtureCredentials(server.url) });
const key = (k: string, sources: string[] = [`tc/${k}.tc`]): FoundKey => ({
  key: k,
  sources,
  priority: 1,
});

const generic = (k: string, over: Record<string, unknown> = {}) => ({
  key: k,
  fields: {
    summary: `Issue ${k}`,
    status: { name: "Open" },
    issuetype: { name: "Task" },
    resolution: null,
    comment: { comments: [] },
    issuelinks: [],
    ...over,
  },
});

describe("one found issue with its linked issues", () => {
  it("loads the issue, its comments and links, and the linked issues in exactly one search", async () => {
    const result = await fetchLinkedIssues({ found: [key("ABC-7")] }, deps());
    const [abc, auto, def] = result.issues;
    expect(abc).toMatchObject({
      key: "ABC-7",
      origin: "found",
      type: "Test",
      status: "In Progress",
      sourceFiles: ["tc/ABC-7.tc"],
      openDefect: false,
    });
    expect(abc.comments).toHaveLength(3);
    expect(abc.comments[1].text).toBe("Workaround agreed for AUTO-9.");
    expect(abc.description).toContain("- The saved card is offered");
    expect(abc.links).toEqual([
      { key: "AUTO-9", relation: "is blocked by" },
      { key: "DEF-12", relation: "relates to" },
    ]);
    expect(auto).toMatchObject({
      key: "AUTO-9",
      origin: "linked",
      type: "Bug",
      openDefect: true,
      linkedFrom: { key: "ABC-7", relation: "is blocked by" },
      sourceFiles: ["tc/ABC-7.tc"],
    });
    expect(auto.description).toBe("The total ignores the coupon.");
    expect(def).toMatchObject({
      key: "DEF-12",
      origin: "linked",
      openDefect: false,
      resolution: "Done",
    });
    // markdown was rendered for each
    expect(abc.markdown).toContain("# ABC-7 · Test · In Progress");
    expect(auto.markdown).toContain("Open defect: yes");
    // one issue request and one search; the links of AUTO-9 (ZZZ-1) were not followed
    expect(server.requests.map((r) => r.path)).toEqual([
      "/rest/api/2/issue/ABC-7",
      "/rest/api/3/search/jql",
    ]);
    expect(result.failures).toEqual([]);
  });

  it("makes only GET requests, with a Basic header and no credential in a URL", async () => {
    await fetchLinkedIssues({ found: [key("ABC-7")] }, deps());
    for (const request of server.requests) {
      expect(request.method).toBe("GET");
      expect(request.authorization).toBe("Basic ***");
      expect(JSON.stringify(request.query)).not.toContain("fixture-token");
    }
  });

  it("keeps only the newest comments of a linked issue and cuts long text", async () => {
    server.custom = ({ path }) => {
      if (path === "/rest/api/2/issue/BIG-1")
        return {
          status: 200,
          body: generic("BIG-1", {
            issuetype: { name: "Story" },
            description: "d".repeat(20000),
            comment: {
              comments: Array.from({ length: 15 }, (_, i) => ({
                author: { displayName: "A" },
                created: `c${i}`,
                body: "x".repeat(5000),
              })),
            },
          }),
        };
    };
    const { issues } = await fetchLinkedIssues(
      { found: [key("BIG-1")] },
      deps(),
    );
    expect(issues[0].description).toHaveLength(8192);
    expect(issues[0].comments).toHaveLength(10);
    expect(issues[0].comments[0].created).toBe("c5");
    expect(issues[0].comments[0].text).toHaveLength(2048);
  });

  it("loads a test with a long project key and the discussion in the ticket linked to it", async () => {
    server.custom = ({ path, query }) => {
      if (path === "/rest/api/2/issue/LONGPROJECT-7")
        return {
          status: 200,
          body: generic("LONGPROJECT-7", {
            issuelinks: [
              {
                type: { inward: "associated with" },
                inwardIssue: { key: "TASK-1" },
              },
            ],
          }),
        };
      if (path === "/rest/api/3/search/jql" && query.jql === "key in (TASK-1)")
        return {
          status: 200,
          body: {
            issues: [
              generic("TASK-1", {
                comment: {
                  comments: Array.from({ length: 12 }, (_, i) => ({
                    author: { displayName: "A" },
                    created: `c${i}`,
                    body: `comment ${i}`,
                  })),
                },
              }),
            ],
          },
        };
    };
    const { issues } = await fetchLinkedIssues(
      { found: [key("LONGPROJECT-7")] },
      deps(),
    );
    expect(issues.map((i) => i.key)).toEqual(["LONGPROJECT-7", "TASK-1"]);
    expect(issues[1].comments.map((c) => c.created)).toEqual(
      Array.from({ length: 10 }, (_, i) => `c${i + 2}`),
    );
    expect(issues[1].markdown).toContain("comment 11");
  });
});

describe("a bad Jira day (FR-014, FR-015)", () => {
  it("loads the others when one issue is missing or forbidden", async () => {
    const result = await fetchLinkedIssues(
      { found: [key("GHO-1"), key("FOR-2"), key("AUTO-9")] },
      deps(),
    );
    expect(result.issues.map((i) => i.key)).toEqual(["AUTO-9"]);
    expect(result.failures).toEqual([
      { key: "GHO-1", reason: "not_found", origin: "found", silent: true },
      { key: "FOR-2", reason: "forbidden", origin: "found", silent: false },
    ]);
  });

  it("shows a linked issue that Jira will not return as a failure, not a silent one", async () => {
    server.custom = ({ path }) =>
      path === "/rest/api/2/issue/SRC-1"
        ? {
            status: 200,
            body: generic("SRC-1", {
              issuelinks: [
                {
                  type: { inward: "relates to", outward: "relates to" },
                  outwardIssue: { key: "NOP-5" },
                },
              ],
            }),
          }
        : path === "/rest/api/3/search/jql"
          ? { status: 200, body: { issues: [] } }
          : undefined;
    const result = await fetchLinkedIssues({ found: [key("SRC-1")] }, deps());
    expect(result.failures).toEqual([
      { key: "NOP-5", reason: "not_found", origin: "linked", silent: false },
    ]);
  });

  it("stops after the first 401 with one notice and no further requests", async () => {
    server.mode = "unauthorized";
    const result = await fetchLinkedIssues(
      {
        found: [
          "AAA-1",
          "AAA-2",
          "AAA-3",
          "AAA-4",
          "AAA-5",
          "AAA-6",
          "AAA-7",
          "AAA-8",
        ].map((k) => key(k)),
        concurrency: 1,
      },
      deps(),
    );
    expect(result.issues).toEqual([]);
    expect(result.notices).toEqual(["unauthorized"]);
    expect(server.requests).toHaveLength(1);
    expect(result.failures).toHaveLength(8);
    expect(result.failures.every((f) => f.reason === "unauthorized")).toBe(
      true,
    );
  });

  it("ends in timed_out for the slow keys when the budget is spent, keeping the finished ones", async () => {
    server.delays.push({ match: /issue\/SLO-/, ms: 2000 });
    const started = Date.now();
    const result = await fetchLinkedIssues(
      { found: [key("AUTO-9"), key("SLO-1"), key("SLO-2")], budgetMs: 300 },
      deps(),
    );
    expect(Date.now() - started).toBeLessThan(1500);
    expect(result.issues.map((i) => i.key)).toEqual(["AUTO-9"]);
    expect(result.failures.map((f) => [f.key, f.reason])).toEqual([
      ["SLO-1", "timed_out"],
      ["SLO-2", "timed_out"],
    ]);
    expect(result.notices).toEqual(["timed_out"]);
  });

  it("stops quietly when the run is cancelled", async () => {
    server.delays.push({ match: /issue\//, ms: 2000 });
    const cancel = new AbortController();
    const pending = fetchLinkedIssues(
      { found: [key("AUTO-9")], signal: cancel.signal },
      deps(),
    );
    setTimeout(() => cancel.abort(), 100);
    const result = await pending;
    expect(result.issues).toEqual([]);
    expect(result.failures).toEqual([]);
    expect(result.notices).toEqual([]);
  });

  it("caps the linked issues at 50 and counts the rest", async () => {
    const linkedKeys = Array.from({ length: 60 }, (_, i) => `LNK-${i + 1}`);
    server.custom = ({ path, query }) => {
      if (path === "/rest/api/2/issue/SRC-1")
        return {
          status: 200,
          body: generic("SRC-1", {
            issuelinks: linkedKeys.map((k) => ({
              type: { inward: "relates to", outward: "relates to" },
              outwardIssue: { key: k },
            })),
          }),
        };
      if (path === "/rest/api/3/search/jql") {
        const asked = /\(([^)]*)\)/.exec(query.jql)![1].split(",");
        return { status: 200, body: { issues: asked.map((k) => generic(k)) } };
      }
    };
    const result = await fetchLinkedIssues({ found: [key("SRC-1")] }, deps());
    expect(result.issues.filter((i) => i.origin === "linked")).toHaveLength(50);
    expect(result.leftOutLinked).toBe(10);
  });

  it("treats a body that fails the schema as unavailable for that issue only", async () => {
    server.custom = ({ path }) =>
      path === "/rest/api/2/issue/BAD-1"
        ? { status: 200, body: { nonsense: true } }
        : undefined;
    const result = await fetchLinkedIssues(
      { found: [key("BAD-1"), key("AUTO-9")] },
      deps(),
    );
    expect(result.issues.map((i) => i.key)).toEqual(["AUTO-9"]);
    expect(result.failures).toEqual([
      { key: "BAD-1", reason: "unavailable", origin: "found", silent: false },
    ]);
  });

  it("never rejects for a Jira problem", async () => {
    server.mode = "error";
    await expect(
      fetchLinkedIssues({ found: [key("AUTO-9")] }, deps()),
    ).resolves.toMatchObject({
      issues: [],
      failures: [{ key: "AUTO-9", reason: "unavailable" }],
    });
  });
});

describe("timing (SC-004)", () => {
  it("20 found issues with linked issues, each answered after 100 ms, finish well inside the budget", async () => {
    server.delays.push({ match: /./, ms: 100 });
    const keys = Array.from({ length: 20 }, (_, i) => `TMR-${i + 1}`);
    server.custom = ({ path, query }) => {
      const m = /\/rest\/api\/2\/issue\/(TMR-\d+)$/.exec(path);
      if (m)
        return {
          status: 200,
          body: generic(m[1], {
            issuelinks: [
              {
                type: { inward: "relates to", outward: "relates to" },
                outwardIssue: { key: `LNK-${m[1].slice(4)}` },
              },
            ],
          }),
        };
      if (path === "/rest/api/3/search/jql") {
        const asked = /\(([^)]*)\)/.exec(query.jql)![1].split(",");
        return { status: 200, body: { issues: asked.map((k) => generic(k)) } };
      }
    };
    const started = Date.now();
    const result = await fetchLinkedIssues(
      { found: keys.map((k) => key(k)) },
      deps(),
    );
    // The product target is 15 s (spec SC-004); 5 s keeps a slow machine from flaking.
    expect(Date.now() - started).toBeLessThan(5000);
    expect(result.issues).toHaveLength(40);
  });
});

describe("Zephyr", () => {
  const withZephyr = () => ({
    ...deps(),
    zephyr: {
      baseUrl: server.url,
      accessKey: "ak",
      secretKey: "fixture-secret",
    },
  });
  const stepRequests = () =>
    server.requests.filter((r) => r.path.includes("/teststep/"));

  it("a Test issue gets its steps across two pages, in order", async () => {
    const result = await fetchLinkedIssues(
      { found: [key("ABC-7")] },
      withZephyr(),
    );
    expect(result.issues[0].steps).toEqual([
      {
        index: 1,
        step: "Open the cart",
        data: "2 items",
        result: "Cart is shown",
      },
      { index: 2, step: "Pay with the saved card", data: "", result: "Paid" },
      { index: 3, step: "Read the receipt", data: "", result: "Total matches" },
    ]);
    expect(result.issues[0].markdown).toContain("## Test steps");
    expect(result.notices).toEqual([]);
    expect(stepRequests().map((r) => [r.method, r.authorization])).toEqual([
      ["GET", "JWT ***"],
      ["GET", "JWT ***"],
    ]);
  });

  it("falls back to API 1.0 when 2.0 answers 404", async () => {
    server.custom = ({ path }) => {
      if (path === "/public/rest/api/2.0/teststep/10007")
        return { status: 404, body: {} };
      if (path === "/public/rest/api/1.0/teststep/10007")
        return { status: 200, body: [{ orderId: 1, step: "Old step" }] };
    };
    const { issues } = await fetchLinkedIssues(
      { found: [key("ABC-7")] },
      withZephyr(),
    );
    expect(issues[0].steps?.map((s) => s.step)).toEqual(["Old step"]);
  });

  it("keeps the issue and adds the notice when Zephyr fails", async () => {
    server.custom = ({ path }) =>
      path.includes("/teststep/") ? { status: 500, body: {} } : undefined;
    const result = await fetchLinkedIssues(
      { found: [key("ABC-7")] },
      withZephyr(),
    );
    expect(result.issues[0].steps).toBeNull();
    expect(result.notices).toEqual(["zephyr_failed"]);
  });

  it("makes no Zephyr request for another issue type", async () => {
    await fetchLinkedIssues({ found: [key("AUTO-9")] }, withZephyr());
    expect(stepRequests()).toEqual([]);
  });
});
