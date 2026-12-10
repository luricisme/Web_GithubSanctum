import { describe, expect, it } from "vitest";
import { SAMPLE_NOW, SAMPLE_PRS } from "@/lib/inbox/sample-data";
import {
  CI_STATES,
  PR_LABELS,
  REVIEW_STATES,
  samplePrSchema,
} from "@/lib/inbox/schema";

const prs = [...SAMPLE_PRS];
const some = (test: (pr: (typeof prs)[number]) => boolean) =>
  expect(prs.some(test)).toBe(true);

describe("sample data (FR-017)", () => {
  it("has a fixed reference time", () => {
    expect(Number.isNaN(Date.parse(SAMPLE_NOW))).toBe(false);
    expect(SAMPLE_NOW).toMatch(/Z$/);
  });

  it("parses with the schema and has unique ids", () => {
    for (const pr of prs) {
      const result = samplePrSchema.safeParse(pr);
      expect(result.success, `${pr.id}: ${result.error?.message}`).toBe(true);
    }
    expect(new Set(prs.map((p) => p.id)).size).toBe(prs.length);
  });

  it("has at least 12 items per tab", () => {
    expect(prs.filter((p) => p.tab === "mine").length).toBeGreaterThanOrEqual(
      12,
    );
    expect(prs.filter((p) => p.tab === "review").length).toBeGreaterThanOrEqual(
      12,
    );
  });

  it("shows every CI, review and label value at least once", () => {
    for (const ci of CI_STATES) some((p) => p.ci === ci);
    for (const review of REVIEW_STATES) some((p) => p.review === review);
    for (const label of PR_LABELS) some((p) => p.labels.includes(label));
  });

  it("carries the draft label exactly when the PR is a draft", () => {
    for (const pr of prs) expect(pr.labels.includes("draft")).toBe(pr.isDraft);
    some((p) => p.isDraft);
  });

  it("covers the awkward lengths and counts", () => {
    some((p) => p.title.length >= 120);
    some((p) => p.repository.name.length >= 40);
    some((p) => p.branch.head.length >= 60);
    some((p) => p.unresolvedThreads >= 100);
    some((p) => p.changedFiles >= 300);
    some((p) => p.additions >= 10_000 && p.deletions >= 9_000);
    some((p) => p.ci === "none");
    some((p) => PR_LABELS.every((label) => p.labels.includes(label)));
  });

  it("covers every relative-time unit", () => {
    some((p) => p.updatedOffsetMinutes < 1);
    some((p) => p.updatedOffsetMinutes >= 1 && p.updatedOffsetMinutes < 60);
    some((p) => p.updatedOffsetMinutes >= 60 && p.updatedOffsetMinutes < 1440);
    some(
      (p) => p.updatedOffsetMinutes >= 1440 && p.updatedOffsetMinutes < 10_080,
    );
    some((p) => p.updatedOffsetMinutes >= 10_080);
  });
});
