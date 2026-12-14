import { describe, expect, it } from "vitest";
import { MAX_FILE_BYTES } from "@/lib/rules/limits";
import {
  exportRuleSet,
  parseRuleSetFile,
  type ExportableRule,
} from "@/lib/rules/markdown";
import { ruleInputSchema } from "@/lib/rules/schema";

const norm = (input: Record<string, unknown>): ExportableRule =>
  ruleInputSchema.parse(input) as ExportableRule;

const fixture: ExportableRule[] = [
  norm({
    title: "Blocker one",
    severity: "blocker",
    rationale: "Why.\n\nSecond paragraph.",
  }),
  norm({
    title: "Major with files",
    severity: "major",
    fileScope: ["*.groovy", "src/api/**"],
    rationale: "Has files.",
    goodExample: "const x = 1;",
    badExample: "var x = 1;",
  }),
  norm({ title: 'Minor, quotes: "and" colons', severity: "minor" }),
  norm({
    title: "Nit with headings in text",
    severity: "nit",
    rationale:
      "# not a title\n## not a rule\n### Good example\n\\# already escaped\n\\\\## double\n#hashtag",
    goodExample:
      "```ts\nlet a = 1;\n```\n\n## heading in an example\n### Bad example",
    badExample: "````\nfour\n````\n---",
  }),
  norm({
    title: "Examples only",
    severity: "nit",
    goodExample: "  indented first line\nsecond",
  }),
  norm({
    title: "Markup stays text",
    severity: "minor",
    rationale: "<script>alert(1)</script> **bold** [x](javascript:y)",
  }),
];

describe("export and import", () => {
  it("round trips every field exactly, in order", () => {
    const text = exportRuleSet({ name: 'My "set": one', rules: fixture });
    const parsed = parseRuleSetFile(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.name).toBe('My "set": one');
    expect(parsed.warnings).toEqual([]);
    expect(parsed.rules).toEqual(fixture);
  });

  it("round trips an empty set and writes the documented header", () => {
    const text = exportRuleSet({ name: "Empty", rules: [] });
    expect(text).toBe('---\nsanctum-rule-set: 1\nname: "Empty"\n---\n');
    expect(parseRuleSetFile(text)).toEqual({
      ok: true,
      name: "Empty",
      rules: [],
      warnings: [],
    });
  });

  it("writes the layout of the contract", () => {
    const text = exportRuleSet({
      name: "TS",
      rules: [fixture[1]],
    });
    expect(text).toBe(
      [
        "---",
        "sanctum-rule-set: 1",
        'name: "TS"',
        "---",
        "",
        "## Major with files",
        "- severity: major",
        '- files: ["*.groovy","src/api/**"]',
        "",
        "Has files.",
        "",
        "### Good example",
        "```",
        "const x = 1;",
        "```",
        "",
        "### Bad example",
        "```",
        "var x = 1;",
        "```",
        "",
      ].join("\n"),
    );
  });

  it("uses a fence longer than any backtick run in the example", () => {
    const text = exportRuleSet({
      name: "F",
      rules: [
        norm({ title: "T", severity: "nit", goodExample: "a ``` b\n`````" }),
      ],
    });
    expect(text).toContain("``````\na ``` b\n`````\n``````");
  });

  it("accepts CRLF and a leading byte order mark", () => {
    const text = `﻿${exportRuleSet({ name: "C", rules: fixture })}`.replaceAll(
      "\n",
      "\r\n",
    );
    const parsed = parseRuleSetFile(text);
    expect(parsed.ok && parsed.rules).toEqual(fixture);
  });
});

describe("warnings", () => {
  it("ignores unknown header keys and unknown fields, with a warning each", () => {
    const parsed = parseRuleSetFile(
      '---\nsanctum-rule-set: 1\nname: "W"\nowner: "someone"\n---\n\nstray text\n\n## R\n- severity: nit\n- weight: 3\n\nBody\n',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.warnings).toEqual([
      "Ignored header field: owner",
      "Text before the first rule was ignored.",
      "Ignored field \"weight\" in rule 'R'.",
    ]);
    expect(parsed.rules[0]).toMatchObject({
      title: "R",
      severity: "nit",
      rationale: "Body",
    });
  });

  it("ignores text outside the fence of an example", () => {
    const parsed = parseRuleSetFile(
      '---\nsanctum-rule-set: 1\nname: "W"\n---\n\n## R\n- severity: nit\n\n### Good example\n```\ncode\n```\nafter\n',
    );
    expect(parsed.ok && parsed.warnings).toEqual([
      "Text outside the code fence of the Good example in rule 'R' was ignored.",
    ]);
  });
});

const header = '---\nsanctum-rule-set: 1\nname: "X"\n---\n';
const refusal = (text: string) => {
  const parsed = parseRuleSetFile(text);
  expect(parsed.ok).toBe(false);
  return parsed.ok ? [] : parsed.problems;
};

describe("refusals name the problem and where", () => {
  it("no header", () => {
    expect(refusal("## R\n- severity: nit\n")[0]).toMatchObject({
      where: "line 1",
    });
  });
  it("an unclosed header", () => {
    expect(refusal("---\nsanctum-rule-set: 1\n")[0].message).toMatch(
      /not closed/,
    );
  });
  it("an unknown or missing format version", () => {
    expect(
      refusal('---\nsanctum-rule-set: 2\nname: "X"\n---\n')[0].message,
    ).toMatch(/Unknown format version 2/);
    expect(refusal('---\nname: "X"\n---\n')[0].message).toMatch(
      /sanctum-rule-set: 1/,
    );
  });
  it("a missing or unquoted name", () => {
    expect(refusal("---\nsanctum-rule-set: 1\n---\n")[0].message).toMatch(
      /needs a name/,
    );
    expect(
      refusal("---\nsanctum-rule-set: 1\nname: plain\n---\n")[0].message,
    ).toMatch(/quoted string/);
  });
  it("a rule without severity", () => {
    expect(refusal(`${header}\n## R\n\nBody\n`)).toEqual([
      {
        where: "line 6, rule 'R'",
        message: expect.stringContaining("severity"),
      },
    ]);
  });
  it("a bad severity, a bad pattern, a long title", () => {
    expect(
      refusal(`${header}\n## R\n- severity: critical\n`)[0].message,
    ).toMatch(/blocker, major, minor or nit/);
    expect(
      refusal(`${header}\n## R\n- severity: nit\n- files: ["../x"]\n`)[0]
        .message,
    ).toMatch(/\.\./);
    expect(
      refusal(`${header}\n## R\n- severity: nit\n- files: nope\n`)[0].message,
    ).toMatch(/JSON list/);
    expect(
      refusal(`${header}\n## ${"a".repeat(121)}\n- severity: nit\n`)[0].message,
    ).toMatch(/at most 120/);
  });
  it("two good examples and an unclosed fence", () => {
    const two = `${header}\n## R\n- severity: nit\n\n### Good example\n\`\`\`\na\n\`\`\`\n\n### Good example\n\`\`\`\nb\n\`\`\`\n`;
    expect(refusal(two)[0].message).toMatch(/More than one "Good example"/);
    const open = `${header}\n## R\n- severity: nit\n\n### Bad example\n\`\`\`\na\n`;
    expect(refusal(open)[0].message).toMatch(/not closed/);
  });
  it("an example heading without a code block", () => {
    expect(
      refusal(
        `${header}\n## R\n- severity: nit\n\n### Good example\ntext only\n`,
      )[0].message,
    ).toMatch(/fenced code block/);
  });
  it("a NUL byte, an oversize file and more than 100 rules", () => {
    expect(refusal(`${header}\u0000`)[0].message).toMatch(/NUL/);
    expect(refusal(header + "x".repeat(MAX_FILE_BYTES))[0].message).toMatch(
      /larger than 256 KiB/,
    );
    const many = Array.from(
      { length: 101 },
      (_, i) => `## R${i}\n- severity: nit\n`,
    ).join("\n");
    expect(refusal(`${header}\n${many}`)[0].message).toMatch(
      /at most 100 rules/,
    );
  });
  it("reports every bad rule, not only the first", () => {
    const text = `${header}\n## A\n- severity: bad\n\n## B\n- severity: worse\n`;
    expect(refusal(text)).toHaveLength(2);
  });
});
