import { describe, expect, it } from "vitest";
import {
  fetchTimeSchema,
  ownerSchema,
  parseRuleTarget,
  repoNameSchema,
  reposFolderSchema,
  ruleKindSchema,
  scopeModeSchema,
} from "@/lib/settings/schema";

describe("fetchTimeSchema", () => {
  it.each(["00:00", "06:00", "23:59"])("accepts %s", (value) => {
    expect(fetchTimeSchema.safeParse(value).success).toBe(true);
  });
  it.each(["24:00", "6:00", "06:60", "0600", "", "06:00 "])(
    "rejects %j",
    (value) => {
      expect(fetchTimeSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("owner and repository names", () => {
  it("stores both in lower case", () => {
    expect(ownerSchema.parse("Octo-Org")).toBe("octo-org");
    expect(repoNameSchema.parse("My.Repo_1")).toBe("my.repo_1");
  });
  it("rejects bad characters and lengths", () => {
    expect(ownerSchema.safeParse("-bad").success).toBe(false);
    expect(ownerSchema.safeParse("a".repeat(40)).success).toBe(false);
    expect(ownerSchema.safeParse("has space").success).toBe(false);
    expect(repoNameSchema.safeParse("a/b").success).toBe(false);
    expect(repoNameSchema.safeParse("a".repeat(101)).success).toBe(false);
  });
});

describe("parseRuleTarget", () => {
  it("reads an owner or owner/repo", () => {
    expect(parseRuleTarget("Octo")).toEqual({ owner: "octo", name: "" });
    expect(parseRuleTarget(" octo/Demo ")).toEqual({
      owner: "octo",
      name: "demo",
    });
  });
  it("returns null for anything else", () => {
    for (const bad of ["", "a/b/c", "/repo", "octo/", "octo/bad name"]) {
      expect(parseRuleTarget(bad)).toBeNull();
    }
  });
});

describe("reposFolderSchema", () => {
  it("accepts full paths", () => {
    expect(reposFolderSchema.safeParse("C:\\Code\\repos").success).toBe(true);
    expect(reposFolderSchema.safeParse("/home/me/repos").success).toBe(true);
  });
  it("rejects relative, dotted, control-character and long paths", () => {
    for (const bad of [
      "repos",
      ".\\repos",
      "C:\\a\\..\\b",
      "C:\\a\\b\u0007",
      "C:\\" + "a".repeat(250),
      "",
    ]) {
      expect(reposFolderSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("closed enums", () => {
  it("accepts only the listed values", () => {
    expect(scopeModeSchema.safeParse("only_selected").success).toBe(true);
    expect(scopeModeSchema.safeParse("everything").success).toBe(false);
    expect(ruleKindSchema.safeParse("hidden").success).toBe(true);
    expect(ruleKindSchema.safeParse("other").success).toBe(false);
  });
});
