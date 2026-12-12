import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AI_FAILURE_REASONS, defaultChanged, fail } from "@/lib/ai/failures";
import { redactText } from "@/lib/ai/redact";
import { redact } from "@/server/log";

describe("failure taxonomy", () => {
  it("has exactly the reasons of contracts/failure-taxonomy.md", () => {
    const doc = readFileSync(
      "specs/005-copilot-cli-spike/contracts/failure-taxonomy.md",
      "utf8",
    );
    const documented = [...doc.matchAll(/^\| `([a-z_]+)` \|/gm)].map(
      (m) => m[1],
    );
    const unique = [...new Set(documented)];
    // The second table repeats reasons as "classification sources"; the first has them all.
    for (const reason of AI_FAILURE_REASONS) expect(unique).toContain(reason);
    for (const reason of unique) expect(AI_FAILURE_REASONS).toContain(reason);
    expect(AI_FAILURE_REASONS).toHaveLength(28);
  });

  it("gives every reason a message that says what to do and a changed value", () => {
    for (const reason of AI_FAILURE_REASONS) {
      const failure = fail(reason);
      expect(failure.message.length).toBeGreaterThan(10);
      expect(["nothing", "worktree", "left_behind"]).toContain(failure.changed);
      expect(failure.changed).toBe(defaultChanged(reason));
    }
  });

  it("keeps detail clean of tokens and bounded", () => {
    const token = "ghp_" + "t".repeat(36);
    const failure = fail("internal", `boom ${token} ${"x".repeat(2000)}`);
    expect(failure.detail).not.toContain(token);
    expect(failure.detail).toContain("[redacted]");
    expect(failure.detail!.length).toBeLessThanOrEqual(501);
  });

  it("lets the caller override changed", () => {
    expect(fail("clone_failed", "partial", "left_behind").changed).toBe(
      "left_behind",
    );
  });
});

describe("redactText stays in step with the server redact", () => {
  it("cleans the same samples", () => {
    const samples = [
      "ghp_" + "a".repeat(36),
      "github_pat_" + "b".repeat(30),
      "Authorization: Bearer abcdef123456",
      "plain text",
    ];
    for (const sample of samples)
      expect(redactText(sample)).toBe(redact(sample));
  });
});
