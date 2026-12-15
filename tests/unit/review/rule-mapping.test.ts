import { expect, it } from "vitest";
import { mapRule } from "@/lib/review/rule-mapping";

const applied = [
  { title: "No any", setName: "TypeScript" },
  { title: "Use  early returns", setName: "General" },
];

it("matches a title ignoring case, outer and repeated spaces", () => {
  expect(mapRule("  no ANY ", applied)).toEqual(applied[0]);
  expect(mapRule("use early returns", applied)).toEqual(applied[1]);
});

it("falls back to general practice for null, empty and unknown rules", () => {
  expect(mapRule(null, applied)).toBeNull();
  expect(mapRule("   ", applied)).toBeNull();
  expect(mapRule("Invented rule", applied)).toBeNull();
  expect(mapRule("No any", [])).toBeNull();
});
