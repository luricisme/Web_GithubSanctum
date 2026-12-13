import {
  MAX_FILE_BYTES,
  MAX_RULES_PER_SET,
  type Severity,
} from "@/lib/rules/limits";
import {
  ruleInputSchema,
  ruleSetNameSchema,
  type RuleInput,
} from "@/lib/rules/schema";

// The rule set file: plain Markdown with a small header, format version 1
// (specs/006-setup-rules-models/contracts/rule-set-file.md). Pure: no I/O, no dependency.

export const FORMAT_VERSION = 1;

export type ExportableRule = {
  title: string;
  severity: Severity;
  rationale: string;
  fileScope: string[];
  goodExample: string | null;
  badExample: string | null;
};

export type Problem = { where: string; message: string };

export type ParsedFile =
  | { ok: true; name: string; rules: RuleInput[]; warnings: string[] }
  | { ok: false; problems: Problem[] };

// ---- export ------------------------------------------------------------------------------------

/** A line that starts with `#` (after any backslashes) gets one more backslash, so it is never a heading. */
const escapeLine = (line: string) => (/^\\*#/.test(line) ? `\\${line}` : line);
const unescapeLine = (line: string) =>
  /^\\+#/.test(line) ? line.slice(1) : line;

/** A fence one backtick longer than the longest run inside, never shorter than three. */
function fence(text: string): string[] {
  const longest = Math.max(
    0,
    ...[...text.matchAll(/`+/g)].map((m) => m[0].length),
  );
  const ticks = "`".repeat(Math.max(3, longest + 1));
  return [ticks, text, ticks];
}

export function exportRuleSet(set: {
  name: string;
  rules: ExportableRule[];
}): string {
  const out = [
    "---",
    `sanctum-rule-set: ${FORMAT_VERSION}`,
    `name: ${JSON.stringify(set.name)}`,
    "---",
    "",
  ];
  for (const rule of set.rules) {
    out.push(`## ${rule.title}`, `- severity: ${rule.severity}`);
    if (rule.fileScope.length > 0)
      out.push(`- files: ${JSON.stringify(rule.fileScope)}`);
    out.push("");
    if (rule.rationale !== "")
      out.push(...rule.rationale.split("\n").map(escapeLine), "");
    if (rule.goodExample !== null)
      out.push("### Good example", ...fence(rule.goodExample), "");
    if (rule.badExample !== null)
      out.push("### Bad example", ...fence(rule.badExample), "");
  }
  return `${out.join("\n").trimEnd()}\n`;
}

// ---- import ------------------------------------------------------------------------------------

const FIELD = /^- ([A-Za-z][\w-]*):[ \t]*(.*)$/;
const EXAMPLE_HEADING = /^### (Good|Bad) example[ \t]*$/;
const OPEN_FENCE = /^(`{3,})[^`]*$/;

type Line = { n: number; text: string };

const trimBlankEnds = (lines: string[]) => {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === "") start += 1;
  while (end > start && lines[end - 1].trim() === "") end -= 1;
  return lines.slice(start, end);
};

export function parseRuleSetFile(input: string): ParsedFile {
  const problems: Problem[] = [];
  const warnings: string[] = [];
  const refuse = (where: string, message: string) =>
    problems.push({ where, message });

  if (new TextEncoder().encode(input).length > MAX_FILE_BYTES)
    return {
      ok: false,
      problems: [
        {
          where: "file",
          message: `The file is larger than ${MAX_FILE_BYTES / 1024} KiB.`,
        },
      ],
    };
  if (input.includes("\u0000"))
    return {
      ok: false,
      problems: [
        {
          where: "file",
          message: "The file is not text (it contains a NUL byte).",
        },
      ],
    };

  const lines: Line[] = input
    .replace(/^\uFEFF/, "")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split("\n")
    .map((text, index) => ({ n: index + 1, text }));

  // Header
  if (lines[0]?.text.trim() !== "---")
    return {
      ok: false,
      problems: [
        {
          where: "line 1",
          message: 'The file must start with a header between "---" lines.',
        },
      ],
    };
  const headerEnd = lines.findIndex(
    (line, i) => i > 0 && line.text.trim() === "---",
  );
  if (headerEnd < 0)
    return {
      ok: false,
      problems: [
        {
          where: "line 1",
          message: 'The header is not closed by a "---" line.',
        },
      ],
    };

  let version: string | null = null;
  let rawName: string | null = null;
  for (const line of lines.slice(1, headerEnd)) {
    if (line.text.trim() === "") continue;
    const match = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(line.text);
    if (!match) {
      refuse(`line ${line.n}`, "A header line must look like key: value.");
      continue;
    }
    if (match[1] === "sanctum-rule-set") version = match[2].trim();
    else if (match[1] === "name") rawName = match[2].trim();
    else warnings.push(`Ignored header field: ${match[1]}`);
  }
  if (version !== String(FORMAT_VERSION))
    refuse(
      "line 2",
      version === null
        ? 'The header needs "sanctum-rule-set: 1".'
        : `Unknown format version ${version}.`,
    );
  let name = "";
  if (rawName === null) refuse("header", "The header needs a name.");
  else {
    try {
      const value: unknown = JSON.parse(rawName);
      const parsedName = ruleSetNameSchema.safeParse(value);
      if (typeof value !== "string")
        refuse("header", "The name must be a quoted string.");
      else if (!parsedName.success)
        refuse("header", parsedName.error.issues[0].message);
      else name = parsedName.data;
    } catch {
      refuse("header", "The name must be a quoted string.");
    }
  }
  if (problems.length > 0) return { ok: false, problems };

  // Rules: each starts at a line beginning with "## ".
  const body = lines.slice(headerEnd + 1);
  const starts = ruleStarts(body);
  if (
    starts.length > 0 &&
    starts[0] > 0 &&
    body.slice(0, starts[0]).some((l) => l.text.trim() !== "")
  )
    warnings.push("Text before the first rule was ignored.");
  if (starts.length === 0 && body.some((l) => l.text.trim() !== ""))
    warnings.push("Text outside any rule was ignored.");
  if (starts.length > MAX_RULES_PER_SET)
    return {
      ok: false,
      problems: [
        {
          where: "file",
          message: `A rule set holds at most ${MAX_RULES_PER_SET} rules.`,
        },
      ],
    };

  const rules: RuleInput[] = [];
  starts.forEach((start, index) => {
    const section = body.slice(start, starts[index + 1] ?? body.length);
    const rule = parseRule(section, refuse, warnings);
    if (rule) rules.push(rule);
  });

  return problems.length > 0
    ? { ok: false, problems }
    : { ok: true, name, rules, warnings };
}

/**
 * The line indexes where a rule starts. A line inside an example's code fence is never a start, so an
 * example may contain Markdown headings.
 */
function ruleStarts(body: Line[]): number[] {
  const starts: number[] = [];
  let fenceLength = 0;
  let expectFence = false;
  body.forEach((line, i) => {
    if (fenceLength > 0) {
      if (new RegExp(`^\`{${fenceLength},}[ \\t]*$`).test(line.text))
        fenceLength = 0;
      return;
    }
    if (line.text.startsWith("## ")) {
      starts.push(i);
      expectFence = false;
    } else if (EXAMPLE_HEADING.test(line.text)) expectFence = true;
    else if (expectFence && line.text.trim() !== "") {
      expectFence = false;
      const open = OPEN_FENCE.exec(line.text);
      if (open) fenceLength = open[1].length;
    }
  });
  return starts;
}

function parseRule(
  section: Line[],
  refuse: (where: string, message: string) => void,
  warnings: string[],
): RuleInput | null {
  const title = section[0].text.slice(3).trim();
  const where = `line ${section[0].n}, rule '${title}'`;
  let i = 1;

  // The field list directly under the title.
  const fields = new Map<string, string>();
  for (; i < section.length; i++) {
    const match = FIELD.exec(section[i].text);
    if (!match) break;
    if (match[1] === "severity" || match[1] === "files")
      fields.set(match[1], match[2].trim());
    else warnings.push(`Ignored field "${match[1]}" in rule '${title}'.`);
  }

  // The rationale runs to the first example heading.
  const rationale: string[] = [];
  for (; i < section.length && !EXAMPLE_HEADING.test(section[i].text); i++)
    rationale.push(unescapeLine(section[i].text));

  // The examples.
  const examples: Record<"Good" | "Bad", string | null> = {
    Good: null,
    Bad: null,
  };
  const seen = new Set<string>();
  while (i < section.length) {
    const heading = EXAMPLE_HEADING.exec(section[i].text);
    if (!heading) {
      i += 1;
      continue;
    }
    const kind = heading[1] as "Good" | "Bad";
    if (seen.has(kind))
      refuse(
        `line ${section[i].n}, rule '${title}'`,
        `More than one "${kind} example".`,
      );
    seen.add(kind);
    i += 1;
    while (i < section.length && section[i].text.trim() === "") i += 1;
    const open = i < section.length ? OPEN_FENCE.exec(section[i].text) : null;
    if (!open) {
      refuse(
        `line ${section[Math.min(i, section.length - 1)].n}, rule '${title}'`,
        `The ${kind} example needs a fenced code block.`,
      );
      continue;
    }
    const startLine = section[i].n;
    const closing = new RegExp(`^\`{${open[1].length},}[ \\t]*$`);
    const content: string[] = [];
    i += 1;
    while (i < section.length && !closing.test(section[i].text))
      content.push(section[i++].text);
    if (i >= section.length) {
      refuse(
        `line ${startLine}, rule '${title}'`,
        "The code fence is not closed.",
      );
      break;
    }
    i += 1; // the closing fence
    examples[kind] = content.join("\n");
    // Anything between this fence and the next heading is outside the fence.
    while (i < section.length && !EXAMPLE_HEADING.test(section[i].text)) {
      if (section[i].text.trim() !== "")
        warnings.push(
          `Text outside the code fence of the ${kind} example in rule '${title}' was ignored.`,
        );
      i += 1;
    }
  }

  const severity = fields.get("severity");
  if (severity === undefined) {
    refuse(
      where,
      "The rule needs a line - severity: blocker, major, minor or nit.",
    );
    return null;
  }
  let fileScope: unknown = [];
  const files = fields.get("files");
  if (files !== undefined) {
    try {
      fileScope = JSON.parse(files);
    } catch {
      refuse(where, 'files must be a JSON list such as ["*.ts"].');
      return null;
    }
    if (
      !Array.isArray(fileScope) ||
      fileScope.some((entry) => typeof entry !== "string")
    ) {
      refuse(where, 'files must be a JSON list of text such as ["*.ts"].');
      return null;
    }
  }
  const parsed = ruleInputSchema.safeParse({
    title,
    severity,
    rationale: trimBlankEnds(rationale).join("\n"),
    fileScope,
    goodExample: examples.Good,
    badExample: examples.Bad,
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] === "severity" ? "severity " : "";
      refuse(where, `${field}${issue.message}`.trim());
    }
    return null;
  }
  return parsed.data;
}
