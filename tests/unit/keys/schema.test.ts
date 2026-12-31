import { describe, expect, it } from "vitest";
import { parseKeys } from "@/lib/keys/schema";

const JIRA = {
  baseUrl: "https://your-site.atlassian.net",
  email: "reviewer@example.invalid",
  apiToken: "fixture-key-jira",
};
const ZEPHYR = {
  baseUrl: "https://prod-api.zephyr4jiracloud.com/connect",
  accessKey: "fixture-key-access",
  secretKey: "fixture-key-secret",
};

const errors = (service: string, fields: Record<string, string>) => {
  const result = parseKeys({ service, fields });
  return result && "errors" in result ? result.errors : result;
};

describe("parseKeys", () => {
  it("takes a complete set and trims it", () => {
    expect(
      parseKeys({ service: "github", fields: { token: " fixture-key \n" } }),
    ).toEqual({ keys: { service: "github", value: { token: "fixture-key" } } });
    expect(
      parseKeys({
        service: "jira",
        fields: { ...JIRA, baseUrl: " https://your-site.atlassian.net/ " },
      }),
    ).toEqual({ keys: { service: "jira", value: JIRA } });
    expect(parseKeys({ service: "zephyr", fields: ZEPHYR })).toEqual({
      keys: { service: "zephyr", value: ZEPHYR },
    });
  });

  it("names every missing field", () => {
    expect(errors("github", {})).toEqual({ token: "Enter the GitHub token." });
    expect(errors("jira", { email: JIRA.email })).toEqual({
      baseUrl: "Enter the Jira address.",
      apiToken: "Enter the Jira API token.",
    });
    expect(errors("zephyr", { ...ZEPHYR, secretKey: "  " })).toEqual({
      secretKey: "Enter the Zephyr secret key.",
    });
  });

  it("takes only an https address, and for Jira only the site", () => {
    for (const baseUrl of ["http://jira.example.invalid", "your-site"])
      expect(errors("jira", { ...JIRA, baseUrl })).toEqual({
        baseUrl: "The Jira address must start with https://.",
      });
    for (const baseUrl of [
      "https://your-site.atlassian.net/jira/software",
      "https://user:pass@your-site.atlassian.net",
      "https://",
    ])
      expect(errors("jira", { ...JIRA, baseUrl })).toEqual({
        baseUrl:
          "The Jira address must be only the site, such as https://your-site.atlassian.net.",
      });
    expect(
      errors("zephyr", { ...ZEPHYR, baseUrl: "https://zephyr.invalid/?a=1" }),
    ).toHaveProperty("baseUrl");
  });

  it("never repeats what was entered", () => {
    const token = "fixture key with spaces";
    expect(errors("github", { token })).toEqual({
      token: "The GitHub token has a character no token has. Copy it again.",
    });
    const all = [
      errors("jira", { ...JIRA, baseUrl: "http://typed.example.invalid" }),
      errors("zephyr", { ...ZEPHYR, baseUrl: "https://typed.invalid/#x" }),
    ];
    expect(JSON.stringify(all)).not.toContain("typed");
  });

  it("refuses what is not from the form", () => {
    for (const input of [
      null,
      "github",
      { service: "copilot", fields: {} },
      { service: "github", fields: { token: 1 } },
    ])
      expect(parseKeys(input)).toBeNull();
  });
});
