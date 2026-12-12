import { isAbsolute as isAbsoluteWin } from "node:path/win32";
import { isAbsolute as isAbsolutePosix } from "node:path/posix";
import { z } from "zod";

// Validation for everything the Setup page saves (contracts/setup-page.md "Validation").

export const fetchTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use the 24-hour format HH:MM.");

export const scopeModeSchema = z.enum(["all_except_hidden", "only_selected"]);
export type ScopeMode = z.infer<typeof scopeModeSchema>;

export const diffLayoutSchema = z.enum(["unified", "split"]);
export type DiffLayout = z.infer<typeof diffLayoutSchema>;

export const ruleKindSchema = z.enum(["hidden", "selected"]);
export type RuleKind = z.infer<typeof ruleKindSchema>;

const lower = (value: string) => value.toLowerCase();

export const ownerSchema = z
  .string()
  .trim()
  .regex(
    /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/,
    "That is not a valid owner name.",
  )
  .transform(lower);

export const repoNameSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{1,100}$/, "That is not a valid repository name.")
  .transform(lower);

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export const reposFolderSchema = z
  .string()
  .trim()
  .min(1, "Enter the folder path.")
  .max(240, "The path is too long.")
  .refine((path) => !CONTROL_CHARACTERS.test(path), {
    message: "The path contains characters that are not allowed.",
  })
  .refine((path) => isAbsoluteWin(path) || isAbsolutePosix(path), {
    message: "Use a full path, for example C:\\Code\\repos.",
  })
  .refine((path) => !path.split(/[\\/]/).includes(".."), {
    message: "The path must not contain '..'.",
  });

export type RuleTarget = { owner: string; name: string };

/** Parses `owner` or `owner/repo`; the name is empty for a whole owner. Null when invalid. */
export function parseRuleTarget(input: string): RuleTarget | null {
  const parts = input.trim().split("/");
  if (parts.length < 1 || parts.length > 2) return null;
  const owner = ownerSchema.safeParse(parts[0]);
  if (!owner.success) return null;
  if (parts.length === 1) return { owner: owner.data, name: "" };
  const name = repoNameSchema.safeParse(parts[1]);
  return name.success ? { owner: owner.data, name: name.data } : null;
}
