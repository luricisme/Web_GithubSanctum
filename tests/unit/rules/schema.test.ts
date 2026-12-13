import { describe, expect, it } from "vitest";
import {
  repoFullNameSchema,
  ruleInputSchema,
  ruleSetNameSchema,
} from "@/lib/rules/schema";

const base = { title: "T", severity: "major" as const };

describe("ruleSetNameSchema", () => {
  it("trims and bounds the name", () => {
    expect(ruleSetNameSchema.parse("  A  ")).toBe("A");
    expect(ruleSetNameSchema.safeParse("").success).toBe(false);
    expect(ruleSetNameSchema.safeParse("a".repeat(80)).success).toBe(true);
    expect(ruleSetNameSchema.safeParse("a".repeat(81)).success).toBe(false);
    expect(ruleSetNameSchema.safeParse("a\nb").success).toBe(false);
  });
});

describe("ruleInputSchema", () => {
  it("accepts the minimum and fills defaults", () => {
    expect(ruleInputSchema.parse(base)).toEqual({
      ...base,
      rationale: "",
      fileScope: [],
      goodExample: null,
      badExample: null,
    });
  });

  it("refuses a missing title, a bad severity and a title starting with #", () => {
    expect(ruleInputSchema.safeParse({ ...base, title: " " }).success).toBe(
      false,
    );
    expect(
      ruleInputSchema.safeParse({ ...base, severity: "critical" }).success,
    ).toBe(false);
    expect(ruleInputSchema.safeParse({ ...base, title: "# x" }).success).toBe(
      false,
    );
    expect(ruleInputSchema.safeParse({ ...base, title: "a\nb" }).success).toBe(
      false,
    );
  });

  it("holds the title and text limits at the boundary", () => {
    expect(
      ruleInputSchema.safeParse({ ...base, title: "a".repeat(120) }).success,
    ).toBe(true);
    expect(
      ruleInputSchema.safeParse({ ...base, title: "a".repeat(121) }).success,
    ).toBe(false);
    expect(
      ruleInputSchema.safeParse({ ...base, rationale: "a".repeat(2000) })
        .success,
    ).toBe(true);
    expect(
      ruleInputSchema.safeParse({ ...base, rationale: "a".repeat(2001) })
        .success,
    ).toBe(false);
  });

  it("normalises line endings and trailing whitespace; an empty example is null", () => {
    const parsed = ruleInputSchema.parse({
      ...base,
      rationale: "a\r\nb  \r\n\r\n",
      goodExample: "   \n",
      badExample: "x = 1\r\n",
    });
    expect(parsed.rationale).toBe("a\nb");
    expect(parsed.goodExample).toBeNull();
    expect(parsed.badExample).toBe("x = 1");
  });

  it("validates, normalises and de-duplicates file patterns and limits them to 20", () => {
    expect(
      ruleInputSchema.parse({
        ...base,
        fileScope: ["src\\a/**", "src/a/**", " *.ts "],
      }).fileScope,
    ).toEqual(["src/a/**", "*.ts"]);
    expect(
      ruleInputSchema.safeParse({ ...base, fileScope: ["../x"] }).success,
    ).toBe(false);
    const twenty = Array.from({ length: 20 }, (_, i) => `a${i}/*`);
    expect(
      ruleInputSchema.safeParse({ ...base, fileScope: twenty }).success,
    ).toBe(true);
    expect(
      ruleInputSchema.safeParse({ ...base, fileScope: [...twenty, "b/*"] })
        .success,
    ).toBe(false);
  });
});

describe("repoFullNameSchema", () => {
  it("accepts owner/name, lower-cased", () => {
    expect(repoFullNameSchema.parse(" Acme/Web.App ")).toBe("acme/web.app");
    expect(repoFullNameSchema.safeParse("acme").success).toBe(false);
    expect(repoFullNameSchema.safeParse("a/b/c").success).toBe(false);
  });
});
