import { isAbsolute } from "node:path";
import type { RunKind } from "@/lib/ai/types";

// The command line of one Copilot CLI run (specs/005-copilot-cli-spike/contracts/ai-module.md,
// "Per-kind run settings"). Pure. The flags that would widen what a run may do are never built: no
// allow-all, no folder trust, no share, no experimental features, and no extra directory other than
// the one per-run folder that holds the prompt.
//
// The prompt never travels as an argument. Live proof L2 showed two things on Windows: Copilot in `-p`
// mode does not read standard input (the model answered "I don't see any input on standard input"), and
// the VS Code shim forwards to the npm `copilot.cmd`, where batch parsing reinterprets `% & | < > ^ "`
// and refuses a newline (`UnsupportedWindowsCommandValue`). So the prompt is written to a file in a
// folder made for this run, the folder is added with `--add-dir`, and `-p` is a fixed instruction to
// read it with the `view` tool (the model read a file full of those characters intact).

/** Tools the model may see, per kind (live proof L2: "Available tools ... are view, grep, glob"). */
export const READ_TOOLS = ["view", "grep", "glob"] as const;
/** TODO(L2-fix): the names of the editing tools are not confirmed yet; `edit` and `create` were listed as
 * disabled in a review run. A fix run is proven in feature 008. */
export const WRITE_TOOLS = ["edit", "create"] as const;

export const FORBIDDEN_FLAGS = [
  "--yolo",
  "--allow-all",
  "--allow-all-tools",
  "--allow-all-paths",
  "--allow-all-urls",
  "--trust-folder",
  "--share",
  "--share-gist",
  "--experimental",
] as const;

/** Flags every Copilot start uses, including the model list: nothing interactive, nothing loaded
 * from the repository, nothing sent to telemetry, no self-update. */
export function commonSafetyFlags(): string[] {
  return [
    "--no-ask-user",
    "--no-auto-update",
    "--disable-client-telemetry",
    "--disable-builtin-mcps",
    "--no-custom-instructions",
  ];
}

// The first character is a letter or digit, so a model name can never read as a flag.
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/;
// A path that cannot be misread by a batch file or a shell: letters, digits, space and . _ - : / \ ( )
const SAFE_PATH = /^[A-Za-z0-9 ._\-:/\\()]+$/;

export const PROMPT_FILE_NAME = "prompt.md";

const forward = (path: string) => path.replace(/\\/g, "/");

export type RunArgs = { args: string[]; stdin: null };

/**
 * `promptDir` is the folder made for this run and `promptFile` the file in it. Both are absolute
 * paths made of safe characters, or this throws (the caller then fails the run as `internal`).
 */
export function buildRunArgs(
  kind: RunKind,
  input: { promptDir: string; promptFile: string; model?: string | null },
): RunArgs {
  for (const path of [input.promptDir, input.promptFile]) {
    if (!isAbsolute(path) || !SAFE_PATH.test(path))
      throw new Error(
        "the prompt folder path is not usable as a command-line value",
      );
  }
  const args: string[] = [
    "-p",
    `Read the file ${forward(input.promptFile)} with the view tool and do exactly what it says.`,
    "--add-dir",
    input.promptDir,
    "--output-format",
    "json",
    ...commonSafetyFlags(),
    "--disallow-temp-dir",
  ];
  if (input.model) {
    if (!MODEL.test(input.model)) throw new Error("model name is not valid");
    args.push("--model", input.model);
  }
  const visible =
    kind === "fix" ? [...READ_TOOLS, ...WRITE_TOOLS] : [...READ_TOOLS];
  args.push(`--available-tools=${visible.join(",")}`);
  args.push("--allow-tool=read");
  if (kind === "fix") args.push("--allow-tool=write");
  if (kind === "review") args.push("--deny-tool=write");
  args.push("--deny-tool=shell", "--deny-tool=url");
  return { args, stdin: null };
}
