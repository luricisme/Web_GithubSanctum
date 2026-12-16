import { describe, expect, it } from "vitest";
import {
  getGithubToken,
  getJiraCredentials,
  getRuntimeConfig,
  getZephyrCredentials,
  parseLoopbackUrl,
} from "@/lib/env";

describe("getGithubToken", () => {
  it("returns the trimmed value", () => {
    expect(getGithubToken({ GITHUB_TOKEN: "  abc  " })).toBe("abc");
  });
  it("returns undefined when missing or empty", () => {
    expect(getGithubToken({})).toBeUndefined();
    expect(getGithubToken({ GITHUB_TOKEN: "" })).toBeUndefined();
    expect(getGithubToken({ GITHUB_TOKEN: "   " })).toBeUndefined();
  });
});

describe("parseLoopbackUrl (research R7)", () => {
  it("accepts only http loopback URLs with a port", () => {
    expect(parseLoopbackUrl("http://127.0.0.1:4010")).toBe(
      "http://127.0.0.1:4010",
    );
    expect(parseLoopbackUrl("http://localhost:4010/")).toBe(
      "http://localhost:4010",
    );
  });
  it("ignores everything else", () => {
    for (const bad of [
      undefined,
      "",
      "https://api.github.com",
      "http://api.github.com:80",
      "http://127.0.0.1",
      "https://127.0.0.1:4010",
      "http://127.0.0.1:4010/path",
      "http://user@127.0.0.1:4010",
      "not a url",
    ]) {
      expect(parseLoopbackUrl(bad)).toBeUndefined();
    }
  });
});

describe("getRuntimeConfig", () => {
  it("honours the fixed clock and fixture tools only while background is off", () => {
    const on = getRuntimeConfig({
      SANCTUM_FIXED_NOW: "2026-12-10T08:00:00+07:00",
      SANCTUM_FIXTURE_TOOLS: "tools.json",
    });
    expect(on.backgroundOff).toBe(false);
    expect(on.fixedNow).toBeUndefined();
    expect(on.fixtureToolsPath).toBeUndefined();

    const off = getRuntimeConfig({
      SANCTUM_BACKGROUND: "off",
      SANCTUM_FIXED_NOW: "2026-12-10T08:00:00+07:00",
      SANCTUM_FIXTURE_TOOLS: "tools.json",
    });
    expect(off.backgroundOff).toBe(true);
    expect(off.fixedNow?.toISOString()).toBe("2026-12-10T01:00:00.000Z");
    expect(off.fixtureToolsPath).toBe("tools.json");
  });

  it("ignores an invalid fixed time", () => {
    const config = getRuntimeConfig({
      SANCTUM_BACKGROUND: "off",
      SANCTUM_FIXED_NOW: "yesterday",
    });
    expect(config.fixedNow).toBeUndefined();
  });

  it("defaults the notification URL and accepts only a loopback override", () => {
    expect(getRuntimeConfig({}).sanctumUrl).toBe("http://127.0.0.1:3000");
    expect(
      getRuntimeConfig({ SANCTUM_URL: "http://localhost:4000" }).sanctumUrl,
    ).toBe("http://localhost:4000");
    expect(
      getRuntimeConfig({ SANCTUM_URL: "https://evil.test" }).sanctumUrl,
    ).toBe("http://127.0.0.1:3000");
  });

  it("passes the loopback GitHub base URL and drops others", () => {
    expect(
      getRuntimeConfig({ GITHUB_API_BASE_URL: "http://127.0.0.1:4010" })
        .githubApiBaseUrl,
    ).toBe("http://127.0.0.1:4010");
    expect(
      getRuntimeConfig({ GITHUB_API_BASE_URL: "https://evil.test" })
        .githubApiBaseUrl,
    ).toBeUndefined();
  });

  it("does not throw at import or with an empty environment", () => {
    expect(() => getRuntimeConfig({})).not.toThrow();
  });
});

describe("Jira and Zephyr credentials (feature 011)", () => {
  const full = {
    JIRA_BASE_URL: "https://example.invalid",
    JIRA_EMAIL: " me@example.invalid ",
    JIRA_API_TOKEN: "tok-123",
  };

  it("returns trimmed values and the names it used", () => {
    expect(getJiraCredentials(full)).toEqual({
      baseUrl: "https://example.invalid",
      email: "me@example.invalid",
      apiToken: "tok-123",
      usedNames: ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"],
    });
  });

  it("lists the names that are missing and never a value", () => {
    const result = getJiraCredentials({
      JIRA_BASE_URL: "https://example.invalid",
      JIRA_API_TOKEN: "secret-value",
    });
    expect(result).toEqual({ missing: ["JIRA_EMAIL"] });
    expect(JSON.stringify(result)).not.toContain("secret-value");
    expect(getJiraCredentials({})).toEqual({
      missing: ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"],
    });
  });

  it("treats a whitespace-only value as missing", () => {
    expect(getJiraCredentials({ ...full, JIRA_API_TOKEN: "   " })).toEqual({
      missing: ["JIRA_API_TOKEN"],
    });
  });

  it("reads EMAIL and API_TOKEN only when the JIRA_ name is absent", () => {
    const aliased = getJiraCredentials({
      JIRA_BASE_URL: "https://example.invalid",
      EMAIL: "alias@example.invalid",
      API_TOKEN: "alias-token",
    });
    expect(aliased).toMatchObject({
      email: "alias@example.invalid",
      usedNames: ["JIRA_BASE_URL", "EMAIL", "API_TOKEN"],
    });
    expect(
      getJiraCredentials({ ...full, EMAIL: "alias@example.invalid" }),
    ).toMatchObject({ email: "me@example.invalid" });
  });

  it("refuses a base URL with a path, credentials or a query", () => {
    for (const bad of [
      "https://example.invalid/jira",
      "https://user:pass@example.invalid",
      "https://example.invalid/?a=1",
      "http://example.invalid",
      "not a url",
    ])
      expect(getJiraCredentials({ ...full, JIRA_BASE_URL: bad })).toEqual({
        missing: ["JIRA_BASE_URL"],
      });
  });

  it("accepts a loopback http URL only for the fixture stack", () => {
    const loop = { ...full, JIRA_BASE_URL: "http://127.0.0.1:4020" };
    expect(getJiraCredentials(loop)).toEqual({ missing: ["JIRA_BASE_URL"] });
    expect(
      getJiraCredentials({ ...loop, SANCTUM_BACKGROUND: "off" }),
    ).toMatchObject({ baseUrl: "http://127.0.0.1:4020" });
  });

  it("returns Zephyr values only when both keys and a URL are there", () => {
    const zephyr = {
      ZEPHYR_ACCESS_KEY: "ak",
      ZEPHYR_SECRET_KEY: "sk",
      ZEPHYR_BASE_URL: "https://zephyr.example.invalid",
    };
    expect(getZephyrCredentials(zephyr)).toEqual({
      baseUrl: "https://zephyr.example.invalid",
      accessKey: "ak",
      secretKey: "sk",
    });
    expect(
      getZephyrCredentials({ ...zephyr, ZEPHYR_SECRET_KEY: "" }),
    ).toBeNull();
    expect(getZephyrCredentials({ ZEPHYR_ACCESS_KEY: "ak" })).toBeNull();
  });
});
