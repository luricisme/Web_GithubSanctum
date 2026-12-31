import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, win32 } from "node:path";
import { promisify } from "node:util";

// The data folder and location.txt, which names it (specs/014-desktop-app/data-model.md, "Files").

const run = promisify(execFile);
const system = (program: string) =>
  win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", program);

/** The one place that does not move: location.txt, the Chromium profile and the default data folder. */
export function homeFolder(): string {
  const local = process.env.LOCALAPPDATA;
  if (!local) throw new Error("LOCALAPPDATA is not set.");
  return join(local, "GithubSanctum");
}

const locationFile = (home: string) => join(home, "location.txt");

/** The folder named in location.txt, or undefined when there is no such file. */
export async function readLocation(home: string): Promise<string | undefined> {
  const file = locationFile(home);
  if (!existsSync(file)) return undefined;
  const text = (await readFile(file)).toString("utf16le");
  return text.replace(/^\uFEFF/, "").trim() || undefined;
}

export async function writeLocation(home: string, folder: string) {
  await mkdir(home, { recursive: true });
  await writeFile(locationFile(home), `\uFEFF${folder}\r\n`, "utf16le");
}

/** Creates nothing, for `--quit` asks as well. `missing`: a folder was chosen but is not there (FR-006d). */
export async function findDataFolder(
  home: string,
): Promise<{ folder: string; missing: boolean }> {
  const named = await readLocation(home);
  if (named) return { folder: named, missing: !existsSync(named) };
  return { folder: join(home, "data"), missing: false };
}

export const clusterFolder = (folder: string) => join(folder, "pgdata");

/** The same test the installer makes. */
export const holdsData = (folder: string) =>
  existsSync(join(clusterFolder(folder), "PG_VERSION"));

/** The PostgreSQL programs cannot open a path with other letters (research R2); the installer has the same rule. */
export const isPlainPath = (folder: string) => /^[\x20-\x7e]+$/.test(folder);

/** Only this account and SYSTEM; what the parent folder allows no longer counts (FR-006e). */
export function accessCommand(folder: string, sid: string) {
  return {
    file: system("icacls.exe"),
    args: [
      folder,
      "/inheritance:r",
      "/grant:r",
      `*${sid}:(OI)(CI)F`,
      "*S-1-5-18:(OI)(CI)F",
    ],
  };
}

export async function restrictAccess(folder: string) {
  const { stdout } = await run(
    system("whoami.exe"),
    ["/user", "/fo", "csv", "/nh"],
    { windowsHide: true },
  );
  const sid = stdout.match(/S-1-[\d-]+/)?.[0];
  if (!sid) throw new Error("The account's identifier could not be read.");
  const { file, args } = accessCommand(folder, sid);
  await run(file, args, { windowsHide: true });
}
