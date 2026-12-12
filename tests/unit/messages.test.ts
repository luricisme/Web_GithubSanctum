import { describe, expect, it } from "vitest";
import {
  ERROR_CODES,
  nextStepFor,
  notTrackedCopy,
  sentenceFor,
  storedCopyNotice,
} from "@/lib/inbox/messages";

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

describe("PR detail copy (feature 004)", () => {
  it("has a code for a PR that cannot be found or read", () => {
    expect(ERROR_CODES).toContain("pr_not_found");
    expect(sentenceFor("pr_not_found")).toMatch(/cannot be found/);
  });

  it("explains a merged or closed PR without calling it an error", () => {
    const { sentence, next } = notTrackedCopy();
    expect(sentence).toMatch(/merged or closed/);
    for (const text of [sentence, next]) {
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text).not.toMatch(TECHNICAL);
      expect(text).not.toMatch(TOKEN_LIKE);
    }
  });

  it("words the stored-copy notice with the failure, the load time and the retry time", () => {
    const text = storedCopyNotice("network", "14:32");
    expect(text).toContain(sentenceFor("network"));
    expect(text).toContain("Showing what was loaded at 14:32");
    expect(text).toContain("may be out of date");
    expect(text).not.toMatch(TECHNICAL);
    expect(storedCopyNotice("rate_limited", "14:32", "15:10")).toContain(
      "15:10",
    );
  });
});
