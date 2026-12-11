import { describe, expect, it } from "vitest";
import { getGithubToken, getRuntimeConfig, parseLoopbackUrl } from "@/lib/env";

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
