import {
  MAX_TEXT,
  MAX_TITLE,
  SEVERITIES,
  type Severity,
} from "@/lib/rules/limits";

// A comment becomes the start of a new rule (spec US7, research R15): its first line is the title, the
// text is the rationale, the finding's severity is the severity. Cut to the limits of the Setup rule
// form, so what is offered always fits it. Pure; the user edits everything before anything is saved.

export type RulePrefill = {
  title: string;
  rationale: string;
  /** null for my own comment: it has no severity, so I must choose one. */
  severity: Severity | null;
};

const firstLine = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== "") ?? "";

export function prefillRule(comment: {
  body: string;
  severity: string | null;
}): RulePrefill {
  // A title is one line and never starts with "#" (the rule file format would read it as a heading).
  const title = firstLine(comment.body)
    .replace(/^#+\s*/, "")
    .slice(0, MAX_TITLE)
    .trim();
  return {
    title,
    rationale: comment.body.trim().slice(0, MAX_TEXT),
    severity: (SEVERITIES as readonly string[]).includes(comment.severity ?? "")
      ? (comment.severity as Severity)
      : null,
  };
}
