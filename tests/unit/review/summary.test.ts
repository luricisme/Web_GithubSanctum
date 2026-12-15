import { expect, it } from "vitest";
import { draftSummary } from "@/lib/review/summary";
import { MAX_SUMMARY } from "@/lib/review/limits";

const c = (path: string, severity: string | null = null) => ({
  path,
  severity,
});

it("is empty for no comments", () => {
  expect(draftSummary([])).toBe("");
});

it("counts comments and files, by severity, and lists a few files", () => {
  const text = draftSummary([
    c("a.ts", "major"),
    c("a.ts", "minor"),
    c("b.ts", "major"),
    c("b.ts"),
  ]);
  expect(text).toBe(
    "4 comments on 2 files: 2 major, 1 minor.\n- a.ts (2)\n- b.ts (2)",
  );
});

it("uses the singular and says nothing about severity when none has one", () => {
  expect(draftSummary([c("a.ts")])).toBe("1 comment on 1 file.\n- a.ts (1)");
});

it("lists no files when there are more than five", () => {
  const many = Array.from({ length: 6 }, (_, i) => c(`f${i}.ts`, "nit"));
  expect(draftSummary(many)).toBe("6 comments on 6 files: 6 nit.");
});

it("has no signature or footer and stays within the limit", () => {
  const text = draftSummary(
    Array.from({ length: 3 }, () => c("a".repeat(MAX_SUMMARY))),
  );
  expect(text.length).toBeLessThanOrEqual(MAX_SUMMARY);
  expect(draftSummary([c("a.ts", "nit")])).not.toMatch(
    /generated|AI|Sanctum|signature/i,
  );
});
