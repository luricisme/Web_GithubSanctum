import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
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

export async function stopPostgres(files: PostgresFiles) {
  const cluster = clusterFolder(files.dataFolder);
  if (!existsSync(join(cluster, "postmaster.pid"))) return;
  // A stale file, left by a computer that lost power, makes this fail; the next start sorts it out.
  await run(files, "pg_ctl.exe", ["stop", "-w", "-m", "fast", "-D", cluster]);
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

async function prepareDatabase(server: string, migrations: string) {
  const admin = postgres(`${server}/postgres`, { max: 1 });
  try {
    const found =
      await admin`select 1 from pg_database where datname = ${DATABASE}`;
    if (found.length === 0) await admin`create database ${admin(DATABASE)}`;
  } finally {
    await admin.end();
  }
  const client = postgres(`${server}/${DATABASE}`, {
    max: 1,
    onnotice: () => {},
  });
  try {
    await migrate(drizzle(client), { migrationsFolder: migrations });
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

/** Creates what is missing, starts the server, brings the schema up to date; returns the address. */
export async function startPostgres(files: PostgresFiles): Promise<string> {
  // Any pgdata folder, even a damaged one, belongs to its password: never write a new one beside it.
  if (!existsSync(clusterFolder(files.dataFolder))) await createCluster(files);
  else if (!existsSync(passwordFile(files)))
    throw new StartError(
      `The file "database-password" is missing from ${files.dataFolder}. Without it the database cannot be opened. Put the file back, then start the app again.`,
    );
  const password = (await readFile(passwordFile(files), "utf8")).trim();
  const server = await start(files, password);
  try {
    await prepareDatabase(server, files.migrations);
  } catch (error) {
    await stopPostgres(files);
    throw error;
  }
  return `${server}/${DATABASE}`;
}
