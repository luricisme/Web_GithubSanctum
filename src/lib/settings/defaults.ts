import { z } from "zod";
import { VERDICTS, type Verdict } from "@/lib/review/limits";

// Feature 012: the values of Setup, Defaults.

export const DEFAULT_LANGUAGE = "English";

/** A language name as I type it. It goes into the AI's task, so only a short name is accepted. */
export const languageSchema = z
  .string()
  .trim()
  .max(40)
  .regex(
    /^\p{L}[\p{L}\p{M} ()-]*$/u,
    "Use a language name: letters, spaces, hyphens and brackets.",
  );

export const verdictSchema = z.enum(VERDICTS);

/** The language to ask for, or undefined when it is English (the prompts then stay as they were). */
export const otherLanguage = (language: string) =>
  language.toLowerCase() === DEFAULT_LANGUAGE.toLowerCase()
    ? undefined
    : language;

/** What the Defaults section shows. */
export type DefaultsPage = {
  verdict: Verdict;
  language: string;
  overrides: { owner: string; name: string; language: string }[];
  /** Known repositories as `owner/name`. */
  repositories: string[];
};
