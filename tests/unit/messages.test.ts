import { describe, expect, it } from "vitest";
import { ERROR_CODES, nextStepFor, sentenceFor } from "@/lib/inbox/messages";

const TECHNICAL = /\bHTTP\b|ECONN|stack|Error:|https?:\/\/|\b\d{3}\b/i;
const TOKEN_LIKE = /gh[pousr]_|github_pat_|Bearer/i;

describe("failure vocabulary (research R14)", () => {
  it.each(ERROR_CODES)("%s has a plain sentence and a next step", (code) => {
    for (const text of [sentenceFor(code), nextStepFor(code)]) {
      expect(text.length).toBeGreaterThan(0);
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text).not.toMatch(TECHNICAL);
      expect(text).not.toMatch(TOKEN_LIKE);
    }
  });

  it("names the retry time for a rate limit", () => {
    expect(sentenceFor("rate_limited", { retryAtLabel: "14:30" })).toContain(
      "14:30",
    );
    expect(sentenceFor("rate_limited")).not.toContain("undefined");
  });
});
