import { describe, expect, it } from "vitest";
import { ruleInputSchema } from "@/lib/rules/schema";
import { ruleSetNameSchema } from "@/lib/rules/schema";
import { STARTER_SETS, starterByKey } from "@/lib/rules/starters";

describe("starter rule sets", () => {
  it("has the four starters, with unique keys and names", () => {
    expect(STARTER_SETS.map((s) => s.key)).toEqual([
      "general",
      "typescript",
      "groovy-katalon",
      "security",
    ]);
    expect(new Set(STARTER_SETS.map((s) => s.name.toLowerCase())).size).toBe(4);
    for (const starter of STARTER_SETS) {
      expect(ruleSetNameSchema.safeParse(starter.name).success).toBe(true);
      expect(starter.description.length).toBeGreaterThan(0);
    }
  });

  it("holds 5 to 8 rules each, all valid under the rule schema", () => {
    for (const starter of STARTER_SETS) {
      expect(starter.rules.length).toBeGreaterThanOrEqual(5);
      expect(starter.rules.length).toBeLessThanOrEqual(8);
      for (const rule of starter.rules) {
        const parsed = ruleInputSchema.safeParse(rule);
        expect(parsed.success, `${starter.key}: ${rule.title}`).toBe(true);
      }
    }
  });

  it("contains no URL, no owner/name, no account-like handle in any text", () => {
    for (const starter of STARTER_SETS) {
      for (const rule of starter.rules) {
        const text = [
          rule.title,
          rule.rationale,
          rule.goodExample,
          rule.badExample,
        ]
          .filter(Boolean)
          .join("\n");
        expect(text, rule.title).not.toMatch(/https?:\/\//i);
        expect(text, rule.title).not.toMatch(
          /\b[a-z0-9-]{2,}\/[a-z0-9._-]{2,}\b/i,
        );
        expect(text, rule.title).not.toMatch(/(^|\s)@[a-z0-9_-]+/i);
      }
    }
  });

  it("looks a starter up by key", () => {
    expect(starterByKey("security")?.name).toBe("Security basics");
    expect(starterByKey("nope")).toBeUndefined();
  });
});
