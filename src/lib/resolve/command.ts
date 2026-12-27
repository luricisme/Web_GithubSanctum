// The quick check command (specs/009-resolve-comments-flow/research.md R8): saved as one line of text, run as a
// program with arguments, never through a shell. Pure.

const MAX_LENGTH = 500;
// Unquoted characters that only mean something to a shell.
const SHELL = /[&|;<>^%$`\n\r]/;
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

export type ParsedCommand =
  { ok: true; argv: string[] } | { ok: false; error: string };

export function parseQuickCheck(text: string): ParsedCommand {
  const input = text.trim();
  if (input === "") return { ok: false, error: "The command is empty." };
  if (input.length > MAX_LENGTH)
    return {
      ok: false,
      error: `The command is longer than ${MAX_LENGTH} characters.`,
    };
  const argv: string[] = [];
  let current = "";
  let inToken = false;
  let quote: '"' | "'" | null = null;
  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      inToken = true;
      continue;
    }
    if (SHELL.test(ch))
      return {
        ok: false,
        error:
          "The command uses shell syntax (& | ; < > ^ % $ or a variable). It runs as a program with arguments, with no shell: put it in a script of your own instead.",
      };
    if (ch === " " || ch === "\t") {
      if (inToken) argv.push(current);
      current = "";
      inToken = false;
      continue;
    }
    current += ch;
    inToken = true;
  }
  if (quote) return { ok: false, error: "A quote is not closed." };
  if (inToken) argv.push(current);
  if (argv.length === 0) return { ok: false, error: "The command is empty." };
  if (ENV_ASSIGNMENT.test(argv[0]))
    return {
      ok: false,
      error:
        "Setting an environment variable first is shell syntax; put it in a script of your own.",
    };
  return { ok: true, argv };
}

/** True when a Windows file name is a script wrapper the app must not start (no shell fallback). */
export const isScriptWrapper = (file: string) =>
  /\.(cmd|bat|ps1|vbs|js)$/i.test(file);
