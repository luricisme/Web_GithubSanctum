import { z } from "zod";
import {
  MAX_NAME,
  MAX_PATTERNS,
  MAX_TEXT,
  MAX_TITLE,
  SEVERITIES,
} from "@/lib/rules/limits";
import { normalisePattern } from "@/lib/rules/patterns";

// Input and view shapes of rule sets and rules (specs/006-setup-rules-models/data-model.md).

/**
 * CRLF to LF, leading blank lines and trailing whitespace of the whole value removed, once, on save.
 * The Markdown file reads a value back the same way, so export then import is exact.
 */
export const normaliseText = (value: string) =>
  value
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .replace(/^(?:[ \t]*\n)+/, "")
    .trimEnd();

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export const ruleSetNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(MAX_NAME, `The name is at most ${MAX_NAME} characters.`)
  .refine((value) => !CONTROL.test(value) && !/[\r\n]/.test(value), {
    message: "The name cannot contain line breaks or control characters.",
  });

const textSchema = z
  .string()
  .max(MAX_TEXT * 2)
  .transform(normaliseText)
  .pipe(
    z
      .string()
      .max(MAX_TEXT, `This is at most ${MAX_TEXT} characters.`)
      .refine((value) => !CONTROL.test(value), {
        message: "This contains characters that are not allowed.",
      }),
  );

const exampleSchema = textSchema.transform((value) =>
  value.trim() === "" ? null : value,
);

const patternSchema = z.string().transform((value, ctx) => {
  const result = normalisePattern(value);
  if (!result.ok) {
    ctx.addIssue({ code: "custom", message: result.message });
    return z.NEVER;
  }
  return result.pattern;
});

export const severitySchema = z.enum(SEVERITIES, {
  error: "Choose blocker, major, minor or nit.",
});

export const ruleInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a title.")
    .max(MAX_TITLE, `The title is at most ${MAX_TITLE} characters.`)
    .refine((value) => !CONTROL.test(value) && !/[\r\n]/.test(value), {
      message: "The title must be one line.",
    })
    .refine((value) => !value.startsWith("#"), {
      message: "The title cannot start with #.",
    }),
  severity: severitySchema,
  rationale: textSchema.default(""),
  fileScope: z
    .array(patternSchema)
    .max(MAX_PATTERNS, `At most ${MAX_PATTERNS} file patterns.`)
    .default([])
    .transform((patterns) => [...new Set(patterns)]),
  goodExample: exampleSchema.nullable().default(null),
  badExample: exampleSchema.nullable().default(null),
});
export type RuleInput = z.infer<typeof ruleInputSchema>;

/** `owner/name`, lower-cased like the repository names of feature 003. */
export const repoFullNameSchema = z
  .string()
  .trim()
  .regex(
    /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/,
    "Use the form owner/name.",
  )
  .transform((value) => value.toLowerCase());

export type RuleView = {
  id: number;
  title: string;
  severity: (typeof SEVERITIES)[number];
  rationale: string;
  fileScope: string[];
  goodExample: string | null;
  badExample: string | null;
  version: number;
};

export type RuleSetView = {
  id: number;
  name: string;
  enabled: boolean;
  scope: "all" | "selected";
  /** `owner/name`, as stored. */
  repos: string[];
  rules: RuleView[];
  version: number;
};
