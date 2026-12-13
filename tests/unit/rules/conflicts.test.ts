import { describe, expect, it } from "vitest";
import {
  findConflicts,
  normaliseTitle,
  type Candidate,
} from "@/lib/rules/conflicts";

let next = 1;
const rule = (
  title: string,
  severity: "blocker" | "major" | "minor" | "nit" = "major",
  fileScope: string[] = [],
  setId = 1,
): Candidate => ({
  ref: { setId, setName: `S${setId}`, ruleId: next++, title, severity },
  fileScope,
});

describe("normaliseTitle", () => {
  it("ignores case, extra spaces and compatibility forms", () => {
    expect(normaliseTitle("  Use   CONST ")).toBe("use const");
    expect(normaliseTitle("ＵＳＥ const")).toBe("use const");
  });
});

describe("findConflicts", () => {
  it("flags a duplicate when severities match and a severity conflict when they differ", () => {
    const a = rule("Use const", "major");
    const b = rule("use  CONST", "major");
    const c = rule("Use const", "nit");
    const { conflicts } = findConflicts([a, b, c]);
    expect(conflicts.map((x) => [x.a.ruleId, x.b.ruleId, x.kind])).toEqual([
      [a.ref.ruleId, b.ref.ruleId, "duplicate"],
      [a.ref.ruleId, c.ref.ruleId, "severity_conflict"],
      [b.ref.ruleId, c.ref.ruleId, "severity_conflict"],
    ]);
  });

  it("does not flag the same title with disjoint file scopes", () => {
    const { conflicts } = findConflicts([
      rule("X", "major", ["*.ts"]),
      rule("X", "nit", ["*.js"]),
    ]);
    expect(conflicts).toEqual([]);
  });

  it("flags when either scope is empty or one pattern is shared", () => {
    expect(
      findConflicts([rule("X", "major", []), rule("X", "major", ["*.js"])])
        .conflicts,
    ).toHaveLength(1);
    expect(
      findConflicts([
        rule("X", "major", ["*.ts", "*.js"]),
        rule("X", "nit", ["*.js"]),
      ]).conflicts,
    ).toHaveLength(1);
  });

  it("flags rules inside one set and across sets", () => {
    const { conflicts } = findConflicts([
      rule("X", "major", [], 1),
      rule("X", "major", [], 2),
    ]);
    expect(conflicts[0]).toMatchObject({ kind: "duplicate" });
    expect(conflicts[0].a.setId).toBe(1);
    expect(conflicts[0].b.setId).toBe(2);
  });

  it("does not flag different titles, even when they mean the same", () => {
    expect(
      findConflicts([rule("Use const"), rule("Prefer const")]).conflicts,
    ).toEqual([]);
  });

  it("returns at most 50 pairs and counts the rest", () => {
    const many = Array.from({ length: 12 }, () => rule("Same"));
    const { conflicts, more } = findConflicts(many); // 66 pairs
    expect(conflicts).toHaveLength(50);
    expect(more).toBe(16);
  });
});
