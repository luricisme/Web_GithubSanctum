import { expect, it } from "vitest";
import { isDuplicateFinding } from "@/lib/review/dedupe";

const base = {
  path: "a.ts",
  side: "RIGHT" as const,
  line: 3,
  ruleTitle: "No any",
};

it("is a duplicate only for the same path, side, line and rule", () => {
  expect(isDuplicateFinding(base, [base])).toBe(true);
  expect(isDuplicateFinding(base, [{ ...base, path: "b.ts" }])).toBe(false);
  expect(isDuplicateFinding(base, [{ ...base, side: "LEFT" }])).toBe(false);
  expect(isDuplicateFinding(base, [{ ...base, line: 4 }])).toBe(false);
  expect(isDuplicateFinding(base, [{ ...base, ruleTitle: "Other" }])).toBe(
    false,
  );
});

it("compares rule titles ignoring case and spaces, and general practice with itself", () => {
  expect(isDuplicateFinding(base, [{ ...base, ruleTitle: "  no   ANY" }])).toBe(
    true,
  );
  expect(
    isDuplicateFinding({ ...base, ruleTitle: null }, [
      { ...base, ruleTitle: null },
    ]),
  ).toBe(true);
  expect(isDuplicateFinding({ ...base, ruleTitle: null }, [base])).toBe(false);
});

it("sees nothing in an empty draft", () => {
  expect(isDuplicateFinding(base, [])).toBe(false);
});
