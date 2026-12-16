import { expect, it } from "vitest";
import { isOpenDefect } from "@/lib/issues/defects";

it("an open defect is a Bug or Defect with no resolution", () => {
  expect(isOpenDefect("Bug", null)).toBe(true);
  expect(isOpenDefect("defect", "")).toBe(true);
  expect(isOpenDefect("Bug", "Fixed")).toBe(false);
  expect(isOpenDefect("Task", null)).toBe(false);
  expect(isOpenDefect("Story", undefined)).toBe(false);
});
