// Makes dist/GithubSanctum-Setup-<version>.exe (specs/014-desktop-app/contracts/packaging.md).
// With --next, for desktop:smoke only: from the parts of that build, a made-up next version with one
// more migration, in dist/next. drizzle/ itself is never touched.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { build } from "electron-builder";
import { startPostgres, stopPostgres } from "../desktop/postgres";

const root = resolve(import.meta.dirname, "..");
const stage = join(root, "dist", "stage");
const web = join(stage, "resources", "web");
const pg = join(stage, "resources", "pg");
const standalone = join(root, ".next", "standalone");
const packageJson = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
);

/** Next.js names files up to 183 characters deep and Windows paths end at 259; installer.nsh has the same number. */
const LONGEST_PATH = 185;
const SERVER_PARTS = ["server.js", "package.json", ".next", "node_modules"];

function runNode(args: string[], env: Record<string, string> = {}) {
  const { status } = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (status !== 0) throw new Error(`${args[0]} ended with ${status}`);
}

const copy = (from: string, to: string, filter?: (path: string) => boolean) =>
  // Links are followed: the build has some that point back into the project.
  cpSync(from, to, { recursive: true, dereference: true, filter });

function stageServer() {
  mkdirSync(web, { recursive: true });
  for (const part of SERVER_PARTS)
    copy(join(standalone, part), join(web, part));
  copy(join(root, ".next", "static"), join(web, ".next", "static"));
  copy(join(root, "drizzle"), join(stage, "resources", "drizzle"));
}

function stagePostgres() {
  const source = join(
    root,
    "node_modules/@embedded-postgres/windows-x64/native",
  );
  const share = join(source, "share");
  const unused = (path: string) =>
    /^(wx|testplug)/i.test(basename(path)) ||
    [join(share, "locale"), join(share, "doc")].includes(path) ||
    (dirname(path) === join(share, "extension") &&
      !basename(path).startsWith("plpgsql"));
  for (const part of ["bin", "lib", "share"])
    copy(join(source, part), join(pg, part), (path) => !unused(path));

  // The package lacks the C++ runtime, which a new Windows does not have either.
  for (const name of ["vcruntime140", "vcruntime140_1", "msvcp140"])
    copyFileSync(
      join(process.env.SystemRoot ?? "C:\\Windows", "System32", `${name}.dll`),
      join(pg, "bin", `${name}.dll`),
    );
}

function stageShell() {
  const app = join(stage, "app");
  copy(join(root, "desktop", "dist"), app);
  writeFileSync(
    join(app, "package.json"),
    JSON.stringify({
      name: "githubsanctum",
      version: packageJson.version,
      description: "A local-first workspace for your GitHub pull requests.",
      author: "GithubSanctum",
      main: "main.js",
    }),
  );
  // electron-builder reads one in its project folder as well.
  writeFileSync(join(stage, "package.json"), "{}");
}

function checkFiles() {
  for (const entry of readdirSync(stage, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isDirectory()) continue;
    const path = join(entry.parentPath, entry.name);
    const installed = relative(stage, path);
    if (/^\.env/i.test(entry.name))
      throw new Error(`An environment file would be packed: ${installed}`);
    const [part] = relative(web, path).split(sep);
    if (part !== ".." && !SERVER_PARTS.includes(part))
      throw new Error(`Not part of the server: ${installed}`);
    if (installed.length > LONGEST_PATH)
      throw new Error(`Path over ${LONGEST_PATH} characters: ${installed}`);
  }
}

/** What was left out of PostgreSQL is not missed: a database can be created, migrated and stopped. */
async function checkPostgres() {
  const temporary = mkdtempSync(join(tmpdir(), "sanctum-build-"));
  const folder = join(temporary, "a folder with spaces");
  const files = {
    programs: join(folder, "pg", "bin"),
    migrations: join(stage, "resources", "drizzle"),
    dataFolder: join(folder, "data"),
  };
  try {
    copy(pg, join(folder, "pg"));
    mkdirSync(join(files.dataFolder, "logs"), { recursive: true });
    await startPostgres(files);
  } finally {
    await stopPostgres(files);
    rmSync(temporary, { recursive: true, force: true, maxRetries: 10 });
  }
}

function pack(output: string) {
  const config = JSON.parse(
    readFileSync(join(root, "desktop", "builder.json"), "utf8"),
  );
  return build({
    projectDir: stage,
    publish: "never",
    config: {
      ...config,
      directories: { ...config.directories, output },
      electronVersion: packageJson.devDependencies.electron,
      nsis: { ...config.nsis, include: join(root, "desktop/installer.nsh") },
    },
  });
}

async function packNext() {
  const [major, minor] = packageJson.version.split(".");
  const app = join(stage, "app", "package.json");
  const migrations = join(stage, "resources", "drizzle");
  const journal = join(migrations, "meta", "_journal.json");
  const added = join(migrations, "9999_update_test.sql");
  const before = [app, journal].map((file) => readFileSync(file, "utf8"));
  const { entries, ...rest } = JSON.parse(before[1]);
  const last = entries.at(-1);
  try {
    writeFileSync(
      app,
      before[0].replace(packageJson.version, `${major}.${Number(minor) + 1}.0`),
    );
    writeFileSync(added, "ALTER TABLE app_meta ADD COLUMN update_test text;");
    const entry = {
      ...last,
      idx: last.idx + 1,
      when: last.when + 1,
      tag: "9999_update_test",
    };
    writeFileSync(
      journal,
      JSON.stringify({ ...rest, entries: [...entries, entry] }),
    );
    await pack(join(root, "dist", "next"));
  } finally {
    [app, journal].forEach((file, i) => writeFileSync(file, before[i]));
    rmSync(added, { force: true });
  }
}

async function main() {
  if (process.platform !== "win32") throw new Error("Run this on Windows.");
  if (process.argv.includes("--next")) return packNext();
  rmSync(join(root, "dist"), { recursive: true, force: true });
  runNode(["node_modules/next/dist/bin/next", "build"], {
    SANCTUM_DESKTOP_BUILD: "1",
    SANCTUM_BACKGROUND: "off",
  });
  if (!existsSync(standalone)) throw new Error("No standalone build was made.");
  runNode(["desktop/build.mjs"]);
  stageServer();
  stagePostgres();
  stageShell();
  checkFiles();
  await checkPostgres();
  await pack(join(root, "dist"));
}

main().catch((error) => {
  console.error(error);
  // Not process.exitCode: a hook that electron-builder installs would end the process with 0.
  process.exit(1);
});
