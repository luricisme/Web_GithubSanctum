import { describe, expect, it } from "vitest";
import { setLinkedIssuesInput } from "@/lib/issues/actions";

describe("setLinkedIssues input", () => {
  it("accepts an owner, a name and a switch, and lower-cases the names", () => {
    expect(
      setLinkedIssuesInput.parse({ owner: "Acme", name: "Web-App", on: true }),
    ).toEqual({ owner: "acme", name: "web-app", on: true });
  });
  it("refuses an unknown key, a bad name and a non-boolean", () => {
    for (const bad of [
      { owner: "acme", name: "web", on: true, keys: ["ABC-1"] },
      { owner: "ac me", name: "web", on: true },
      { owner: "acme", name: "we/b", on: true },
      { owner: "acme", name: "web", on: "yes" },
      { owner: "acme", name: "web" },
    ])
      expect(setLinkedIssuesInput.safeParse(bad).success).toBe(false);
  });
});
