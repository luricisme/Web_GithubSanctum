import { expect, it } from "vitest";
import {
  BATCH_DIFF_CHARS,
  DEFAULT_VERDICT,
  DELETE_REASONS,
  DELETE_REASON_LABELS,
  MAX_BATCHES,
  MAX_COMMENT,
  SOURCE_LABELS,
  VERDICTS,
  VERDICT_LABELS,
} from "@/lib/review/limits";

it("keeps the numbers of research R18", () => {
  expect(MAX_COMMENT).toBeLessThan(65_536);
  expect(BATCH_DIFF_CHARS).toBe(500_000);
  expect(MAX_BATCHES).toBe(40);
});

it("defaults the verdict to Comment and labels every closed value", () => {
  expect(DEFAULT_VERDICT).toBe("COMMENT");
  for (const verdict of VERDICTS) expect(VERDICT_LABELS[verdict]).toBeTruthy();
  expect(DELETE_REASONS).toEqual([
    "wrong",
    "not_relevant",
    "duplicate",
    "too_minor",
  ]);
  for (const reason of DELETE_REASONS)
    expect(DELETE_REASON_LABELS[reason]).toBeTruthy();
  expect(Object.keys(SOURCE_LABELS)).toEqual(["ai", "mine", "github_pending"]);
});
