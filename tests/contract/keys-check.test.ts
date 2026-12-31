import type { AddressInfo } from "node:net";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { savedKeys } from "@/lib/env";
import type { NewKeys } from "@/lib/keys/schema";
import { saveKeys } from "@/server/keys";
import { installBridge, removeBridge } from "../support/desktop-bridge";
import {
  startFixtureServer,
  type FixtureMode,
  type FixtureServer,
  type LoggedRequest,
} from "../support/github-fixture-server";
import { answer } from "../support/github-test-client";
import {
  startJiraFixtureServer,
  type JiraFixtureServer,
} from "../support/jira-fixture-server";

// Entered keys are checked with one read, and only accepted ones reach the shell (constitution XIV).

const JIRA_SITE = "https://jira.example.invalid";
const GITHUB = {
  service: "github",
  value: { token: "fixture-key-github" },
} satisfies NewKeys;
const JIRA = {
  service: "jira",
  value: {
    baseUrl: JIRA_SITE,
    email: "reviewer@example.invalid",
    apiToken: "fixture-key-jira",
  },
} satisfies NewKeys;
const ZEPHYR = {
  service: "zephyr",
  value: {
    baseUrl: "https://zephyr.example.invalid",
    accessKey: "fixture-key-access",
    secretKey: "fixture-key-secret",
  },
} satisfies NewKeys;

let github: FixtureServer;
let fineGrained: FixtureServer;
let jira: JiraFixtureServer;
let shell: ReturnType<typeof installBridge>;

const origin = (server: FixtureServer) =>
  `http://127.0.0.1:${(server.server.address() as AddressInfo).port}`;
const user = (headers?: Record<string, string>) =>
  answer({ method: "GET", path: "/user" }, { login: "octo-dev" }, { headers });
const setMode = (mode: FixtureMode) =>
  fetch(`${origin(github)}/__control`, {
    method: "POST",
    body: JSON.stringify({ mode }),
  });
const githubLog = async () =>
  (await (await fetch(`${origin(github)}/__log`)).json()) as LoggedRequest[];

beforeAll(async () => {
  github = await startFixtureServer({
    port: 0,
    fixtures: [user({ "x-oauth-scopes": "repo, read:org" })],
  });
  fineGrained = await startFixtureServer({ port: 0, fixtures: [user()] });
  jira = await startJiraFixtureServer();
});
afterAll(() =>
  Promise.all([github.close(), fineGrained.close(), jira.close()]),
);

beforeEach(async () => {
  await fetch(`${origin(github)}/__reset`, { method: "POST" });
  jira.mode = "ok";
  jira.requests.length = 0;
  shell = installBridge();
  vi.stubEnv("GITHUB_API_BASE_URL", origin(github));
  // The form takes only https addresses, so the site's requests are led to the local server here.
  const send = globalThis.fetch;
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
    send(String(input).replace(JIRA_SITE, jira.url), init),
  );
});
afterEach(() => {
  removeBridge();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Saves, with a shell that answers `result`. */
async function save(keys: NewKeys, result: unknown = { ok: true }) {
  const saving = saveKeys(keys);
  await vi.waitFor(() => expect(shell.sent).toHaveLength(1));
  // Not in use before the shell has them.
  expect(savedKeys()[keys.service]).toBe(false);
  shell.reply(shell.sent[0], result);
  return saving;
}

describe("a GitHub key", () => {
  it("is saved when accepted, after one read", async () => {
    expect(await save(GITHUB)).toEqual({
      kind: "connected",
      login: "octo-dev",
      extraScopes: [],
    });
    expect(shell.sent[0]).toMatchObject({ type: "saveKeys", save: GITHUB });
    expect(savedKeys().github).toBe(true);
    expect(await githubLog()).toEqual([
      expect.objectContaining({ method: "GET", path: "/user" }),
    ]);
  });

  it("is saved with more permissions than needed, which are named", async () => {
    await setMode("extra_scope");
    expect(await save(GITHUB)).toMatchObject({
      kind: "connected",
      extraScopes: ["gist", "workflow"],
    });
  });

  it.each([
    ["unauthorized", { kind: "token_rejected" }],
    ["missing_scope", { kind: "missing_scope", missing: ["read:org"] }],
    ["rate_limited", { kind: "rate_limited" }],
    ["server_error", { kind: "unreachable", service: "GitHub" }],
  ] as const)("is not saved: %s", async (mode, outcome) => {
    await setMode(mode);
    expect(await saveKeys(GITHUB)).toMatchObject(outcome);
    expect(shell.sent).toEqual([]);
    expect(savedKeys().github).toBe(false);
  });

  it("is not saved when it is fine-grained", async () => {
    vi.stubEnv("GITHUB_API_BASE_URL", origin(fineGrained));
    expect(await saveKeys(GITHUB)).toEqual({ kind: "fine_grained_token" });
    expect(shell.sent).toEqual([]);
  });

  it("is not saved when GitHub cannot be reached", async () => {
    vi.stubEnv("GITHUB_API_BASE_URL", "http://127.0.0.1:1");
    expect(await saveKeys(GITHUB)).toEqual({
      kind: "unreachable",
      service: "GitHub",
    });
    expect(shell.sent).toEqual([]);
  });

  it("is not in use when the shell could not keep it", async () => {
    expect(
      await save(GITHUB, { ok: false, reason: "encryption_unavailable" }),
    ).toEqual({ kind: "encryption_unavailable" });
    expect(savedKeys().github).toBe(false);
  });
});

describe("Jira and Zephyr keys", () => {
  it("are saved when Jira accepts them, after one read", async () => {
    expect(await save(JIRA)).toEqual({
      kind: "jira_connected",
      displayName: "Test Reviewer",
    });
    expect(jira.requests).toEqual([
      expect.objectContaining({ method: "GET", path: "/rest/api/2/myself" }),
    ]);
  });

  it.each([
    ["unauthorized", { kind: "jira_rejected" }],
    ["error", { kind: "unreachable", service: "Jira" }],
  ] as const)("are not saved: %s", async (mode, outcome) => {
    jira.mode = mode;
    expect(await saveKeys(JIRA)).toEqual(outcome);
    expect(shell.sent).toEqual([]);
  });

  it("Zephyr needs Jira, and is not asked anything", async () => {
    expect(await saveKeys(ZEPHYR)).toEqual({ kind: "jira_first" });
    expect(shell.sent).toEqual([]);

    removeBridge();
    shell = installBridge({
      keys: { version: 1, jira: JIRA.value },
    });
    expect(await save(ZEPHYR)).toEqual({ kind: "zephyr_saved" });
    expect(jira.requests).toEqual([]);
  });
});
