import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { childEnv } from "@/server/exec";

// Open in VS Code (specs/009-resolve-comments-flow/research.md R9). On Windows `code` is a `.cmd` wrapper, which
// the app never starts through a shell (constitution XII), so the editor's own `Code.exe` is looked for in the
// standard places and started with one argument: the PR's worktree folder. Never my own checkout.

type Env = Record<string, string | undefined>;

export function codeExeCandidates(env: Env = process.env): string[] {
  const out: string[] = [];
  const add = (root: string | undefined, ...parts: string[]) => {
    if (root && isAbsolute(root)) out.push(join(root, ...parts));
  };
  add(env.LOCALAPPDATA, "Programs", "Microsoft VS Code", "Code.exe");
  add(env.ProgramFiles, "Microsoft VS Code", "Code.exe");
  add(env["ProgramFiles(x86)"], "Microsoft VS Code", "Code.exe");
  return out;
}

const isFile = (path: string) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

export function findCodeExe(
  env: Env = process.env,
  exists: (path: string) => boolean = isFile,
): string | null {
  return codeExeCandidates(env).find(exists) ?? null;
}

export type Launch = (file: string, args: string[]) => Promise<boolean>;

/** Starts the editor detached and reports whether it started; the editor keeps running without this app. */
const launch: Launch = (file, args) =>
  new Promise((resolve) => {
    try {
      const child = spawn(file, args, {
        shell: false,
        detached: true,
        stdio: "ignore",
        env: childEnv() as NodeJS.ProcessEnv,
      });
      child.once("error", () => resolve(false));
      child.once("spawn", () => {
        child.unref();
        resolve(true);
      });
    } catch {
      resolve(false);
    }
  });

export type OpenResult = { ok: true } | { ok: false; path: string };

export async function openFolderInVsCode(
  folder: string,
  deps: { find?: () => string | null; launch?: Launch } = {},
): Promise<OpenResult> {
  if (!isAbsolute(folder) || folder.includes("\0"))
    return { ok: false, path: folder };
  const exe = (deps.find ?? (() => findCodeExe()))();
  if (exe === null) return { ok: false, path: folder };
  const started = await (deps.launch ?? launch)(exe, [folder]);
  return started ? { ok: true } : { ok: false, path: folder };
}
