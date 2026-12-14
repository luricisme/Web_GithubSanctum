import { expect, it } from "vitest";
import { prefillRule } from "@/lib/review/prefill-rule";
import { MAX_TEXT, MAX_TITLE } from "@/lib/rules/limits";

it("takes the first line as the title, the text as the rationale and the finding's severity", () => {
  expect(
    prefillRule({
      body: "Use a real type.\nAny hides bugs.",
      severity: "major",
    }),
  ).toEqual({
    title: "Use a real type.",
    rationale: "Use a real type.\nAny hides bugs.",
    severity: "major",
  });
});

it("skips leading blank lines, drops heading marks, and has no severity for my own comment", () => {
  const out = prefillRule({
    body: "\n\n  ## Prefer early returns\nBody",
    severity: null,
  });
  expect(out.title).toBe("Prefer early returns");
  expect(out.severity).toBeNull();
  expect(prefillRule({ body: "x", severity: "weird" }).severity).toBeNull();
});

it("cuts the title and the rationale to the limits of the rule form", () => {
  const out = prefillRule({
    body: "t".repeat(MAX_TITLE + 50) + "\n" + "r".repeat(MAX_TEXT + 100),
    severity: "nit",
  });
  expect(out.title).toHaveLength(MAX_TITLE);
  expect(out.rationale.length).toBe(MAX_TEXT);
});

it("gives an empty title for text with no content, so the form asks for one", () => {
  expect(prefillRule({ body: " \n ", severity: "nit" }).title).toBe("");
});
