import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import {
  cp,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { FIRST_START } from "@/lib/desktop/messages";
import { clusterFolder } from "./data-folder";
import { rotate } from "./log";
import { StartError } from "./start";

// The embedded PostgreSQL (data-model.md). Its programs are run only from the app's own folder and
// only for the app's own data folder; the machine may have a PostgreSQL of its own.

const USER = "sanctum";
const DATABASE = "sanctum";

export type PostgresFiles = {
  /** The folder with initdb.exe, pg_ctl.exe and postgres.exe. */
  programs: string;
  migrations: string;
  dataFolder: string;
};

/** The user's own PG* settings are for another server. */
function environment() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)),
  ) as NodeJS.ProcessEnv;
}

/** Output is not read: the server started by pg_ctl would keep the pipe open for its whole life. */
function run(files: PostgresFiles, program: string, args: string[]) {
  return new Promise<number | null>((done, fail) => {
    spawn(join(files.programs, program), args, {
      env: environment(),
      stdio: "ignore",
      windowsHide: true,
    })
      .on("error", fail)
      .on("exit", done);
  });
}

export function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const probe = createServer().on("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() =>
        typeof address === "object" && address
          ? done(address.port)
          : fail(new Error("No free port.")),
      );
    });
  });
}

const isRunning = (files: PostgresFiles) =>
  existsSync(join(clusterFolder(files.dataFolder), "postmaster.pid"));
const stopArguments = (files: PostgresFiles) => [
  ...["stop", "-w", "-m", "fast"],
  ...["-D", clusterFolder(files.dataFolder)],
];

export async function stopPostgres(files: PostgresFiles) {
  // A stale file, left by a computer that lost power, makes this fail; the next start sorts it out.
  if (isRunning(files)) await run(files, "pg_ctl.exe", stopArguments(files));
}

/** Without giving control back, for when Windows ends the session: it waits only for the handler. */
export function stopPostgresNow(files: PostgresFiles) {
  if (isRunning(files))
    spawnSync(join(files.programs, "pg_ctl.exe"), stopArguments(files), {
      env: environment(),
      stdio: "ignore",
      windowsHide: true,
      timeout: 4_000, // Windows ends a program that takes 5 s
    });
}

const passwordFile = (files: PostgresFiles) =>
  join(files.dataFolder, "database-password");

async function createCluster(files: PostgresFiles) {
  const unfinished = `${clusterFolder(files.dataFolder)}.new`;
  await rm(unfinished, { recursive: true, force: true });
  await writeFile(passwordFile(files), randomBytes(32).toString("hex"));
  const code = await run(files, "initdb.exe", [
    "-D",
    unfinished,
    "-U",
    USER,
    "-A",
    "scram-sha-256",
    `--pwfile=${passwordFile(files)}`,
    "-E",
    "UTF8",
    "--locale=C",
  ]);
  if (code !== 0) throw new Error(`initdb ended with ${code}`);
  // Renamed only when complete, so an interrupted first start begins again.
  await rename(unfinished, clusterFolder(files.dataFolder));
}

async function start(files: PostgresFiles, password: string): Promise<string> {
  const log = join(files.dataFolder, "logs", "postgres.log");
  rotate(log);
  // Another program may take the free port first, so a failed start gets another one.
  for (let attempt = 1; ; attempt += 1) {
    const port = await freePort();
    const code = await run(files, "pg_ctl.exe", [
      "start",
      "-w",
      "-D",
      clusterFolder(files.dataFolder),
      "-l",
      log,
      "-o",
      `-p ${port} -h 127.0.0.1`,
    ]);
    if (code === 0) return `postgres://${USER}:${password}@127.0.0.1:${port}`;
    if (attempt === 3) throw new Error(`pg_ctl start ended with ${code}`);
  }
}

export type MigrationState = "new" | "current" | "older" | "newer";

/** Both are the times in the migration journal (data-model.md, "Migration state"). */
export function compareMigrations(
  applied: number[],
  shipped: number[],
): MigrationState {
  if (applied.length === 0) return "new";
  if (applied.some((when) => !shipped.includes(when))) return "newer";
  return Math.max(...applied) < Math.max(...shipped) ? "older" : "current";
}

const BACKUPS_KEPT = 5;
const BACKUP_NAME = /^\d{4}-\d\d-\d\dT[\d-]+Z$/;

/** Copies the stopped cluster to `backups` and removes what is over the limit (FR-008). */
export async function backUp(dataFolder: string, at = new Date()) {
  const cluster = clusterFolder(dataFolder);
  if (existsSync(join(cluster, "postmaster.pid")))
    throw new Error("The database is still running, so it was not copied.");
  const backups = join(dataFolder, "backups");
  await mkdir(backups, { recursive: true });
  const remove = (name: string) =>
    rm(join(backups, name), { recursive: true, force: true, maxRetries: 5 });
  const named = async (pattern: RegExp) =>
    (await readdir(backups)).filter((name) => pattern.test(name)).sort();

  for (const unfinished of await named(/Z\.part$/)) await remove(unfinished);
  const name = at.toISOString().replace(/[:.]/g, "-");
  const part = `${name}.part`;
  await cp(cluster, join(backups, part), { recursive: true });
  await rename(join(backups, part), join(backups, name));
  // A backup that cannot be removed now goes the next time; the new one is there.
  for (const old of (await named(BACKUP_NAME)).slice(0, -BACKUPS_KEPT))
    await remove(old).catch(() => {});
}

/** Changes existing data only after a backup, and never data of a newer version (FR-008, FR-009). */
export async function bringUpToDate(
  state: MigrationState,
  steps: Record<"stop" | "backUp" | "start" | "migrate", () => Promise<void>>,
) {
  if (state === "newer")
    throw new StartError(
      "Your data was written by a newer version of GithubSanctum. Install that version, or a later one. Your data was not changed.",
    );
  if (state === "older") {
    await steps.stop();
    try {
      await steps.backUp();
    } catch (cause) {
      throw new StartError(
        "This version has to update your data, but the backup it makes first failed. Your data was not changed. Check that the drive of the data folder has free space, then start the app again.",
        { cause },
      );
    }
    await steps.start();
  }
  await steps.migrate();
}

async function createDatabase(server: string) {
  const admin = postgres(`${server}/postgres`, { max: 1 });
  try {
    const found =
      await admin`select 1 from pg_database where datname = ${DATABASE}`;
    if (found.length === 0) await admin`create database ${admin(DATABASE)}`;
  } finally {
    await admin.end();
  }
}

async function appliedMigrations(server: string): Promise<number[]> {
  const client = postgres(`${server}/${DATABASE}`, { max: 1 });
  try {
    const [{ history }] =
      await client`select to_regclass('drizzle.__drizzle_migrations') as history`;
    if (!history) return [];
    const rows =
      await client`select created_at from drizzle.__drizzle_migrations`;
    return rows.map((row) => Number(row.created_at));
  } finally {
    await client.end();
  }
}

async function runMigrations(server: string, migrationsFolder: string) {
  const client = postgres(`${server}/${DATABASE}`, {
    max: 1,
    onnotice: () => {},
  });
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

/** True until the first-start screen was finished or skipped. */
export async function isFirstStart(databaseUrl: string): Promise<boolean> {
  const client = postgres(databaseUrl, { max: 1 });
  try {
    const done =
      await client`select 1 from app_meta where key = ${FIRST_START}`;
    return done.length === 0;
  } finally {
    await client.end();
  }
}

/** Creates what is missing, starts the server, brings the data up to date; returns the address. */
export async function startPostgres(files: PostgresFiles): Promise<string> {
  // Any pgdata folder, even a damaged one, belongs to its password: never write a new one beside it.
  if (!existsSync(clusterFolder(files.dataFolder))) await createCluster(files);
  else if (!existsSync(passwordFile(files)))
    throw new StartError(
      `The file "database-password" is missing from ${files.dataFolder}. Without it the database cannot be opened. Put the file back, then start the app again.`,
    );
  const password = (await readFile(passwordFile(files), "utf8")).trim();
  let server = await start(files, password);
  try {
    await createDatabase(server);
    const shipped = readMigrationFiles({ migrationsFolder: files.migrations });
    const state = compareMigrations(
      await appliedMigrations(server),
      shipped.map((migration) => migration.folderMillis),
    );
    await bringUpToDate(state, {
      stop: () => stopPostgres(files),
      backUp: () => backUp(files.dataFolder),
      start: async () => {
        server = await start(files, password);
      },
      migrate: () => runMigrations(server, files.migrations),
    });
  } catch (error) {
    await stopPostgres(files);
    throw error;
  }
  return `${server}/${DATABASE}`;
}
