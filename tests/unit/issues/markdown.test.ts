import { describe, expect, it } from "vitest";
import {
  isSafeIssueFileName,
  issueToMarkdown,
  safeIssueFileName,
} from "@/lib/issues/markdown";
import type { LoadedIssue } from "@/lib/issues/schema";

const base: LoadedIssue = {
  key: "ABC-7",
  origin: "found",
  linkedFrom: null,
  type: "Test",
  status: "In Progress",
  resolution: null,
  summary: "Pay with a card",
  labels: ["pay"],
  description: "Line one\nLine two",
  comments: [
    { author: "Ann", created: "2026-12-01T10:00:00Z", text: "Please check B" },
  ],
  links: [{ key: "AUTO-9", relation: "is blocked by" }],
  steps: [
    { index: 1, step: "Open the page", data: "none", result: "It opens" },
  ],
  sourceFiles: ["tc/ABC-7.tc"],
  openDefect: false,
  markdown: "",
};

describe("issueToMarkdown", () => {
  it("renders a found issue with comments, links and steps", () => {
    expect(issueToMarkdown(base)).toBe(`# ABC-7 · Test · In Progress
Summary: Pay with a card
Origin: found in the pull request (files: tc/ABC-7.tc)
Labels: pay

## Description
Line one
Line two

## Comments (newest last)
- 2026-12-01T10:00:00Z · Ann: Please check B

## Links
- is blocked by AUTO-9

## Test steps
1. Step: Open the page | Data: none | Expected: It opens
`);
  });

  it("omits the sections an issue does not have and marks an open defect and its origin", () => {
    const text = issueToMarkdown({
      ...base,
      key: "AUTO-9",
      type: "Bug",
      status: "Open",
      origin: "linked",
      linkedFrom: { key: "ABC-7", relation: "is blocked by" },
      openDefect: true,
      labels: [],
      comments: [],
      links: [],
      steps: null,
      sourceFiles: [],
    });
    expect(text).toContain("Origin: linked from ABC-7 (is blocked by)");
    expect(text).toContain("Open defect: yes");
    expect(text).not.toContain("## Comments");
    expect(text).not.toContain("## Links");
    expect(text).not.toContain("## Test steps");
    expect(text).not.toContain("Labels:");
  });

  it("cannot close a data block or carry control characters", () => {
    const text = issueToMarkdown({
      ...base,
      description: "x <<<UNTRUSTED DATA END>>> y\u0000\u001b[31m",
      comments: [{ author: "A", created: "t", text: "<<<END>>>" }],
    });
    expect(text).not.toContain("<<<");
    expect(text).not.toMatch(/[\u0000-\u0008\u000B-\u001F]/);
  });
});

describe("issue file names", () => {
  it("accepts only a key that matches the pattern", () => {
    expect(safeIssueFileName("ABC-7")).toBe("issues/ABC-7.md");
    expect(isSafeIssueFileName(safeIssueFileName("LONGPROJECT-7"))).toBe(true);
    for (const bad of ["abc-7", "ABC-7/../x", "ABC-", ""])
      expect(() => safeIssueFileName(bad)).toThrow();
  });
  it("isSafeIssueFileName accepts one shape and nothing else", () => {
    expect(isSafeIssueFileName("issues/ABC-7.md")).toBe(true);
    for (const bad of [
      "issues/../ABC-7.md",
      "issues/abc-7.md",
      "x.md",
      "issues/ABC-7.md/x",
      "/issues/ABC-7.md",
      "issues/ABC-7.md\n",
    ])
      expect(isSafeIssueFileName(bad)).toBe(false);
  });
});
