/**
 * Database connectivity check: `npm run db:check` (add `-- --wait` to poll up to 30 s).
 * Exits 0 with a success line, or 1 with one actionable message (FR-008).
 */
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { getEnv } from "../src/lib/env";

export type CheckResult =
  { ok: true; message: string } | { ok: false; message: string };

const START_HINT =
  "Start it with `npm run db:up`. If Podman says it cannot connect, run `podman machine start` first.";

function describeFailure(error: unknown, where: string): string {
  const code = (error as { code?: string }).code;
  if (
    code === "ECONNREFUSED" ||
    code === "CONNECT_TIMEOUT" ||
    code === "ETIMEDOUT"
  ) {
    return `Database is not reachable at ${where}. ${START_HINT}`;
  }
  if (code === "28P01" || code === "28000") {
    return `Database at ${where} rejected the login. Check that DATABASE_URL in .env uses the POSTGRES_PASSWORD the database was created with, and that no other PostgreSQL already uses this port (set POSTGRES_PORT in .env, see .env.example).`;
  }
  if (code === "3D000") {
    return `Database at ${where} is running but the database in DATABASE_URL does not exist. Check DATABASE_URL in .env against compose.yaml.`;
  }
  const detail = error instanceof Error ? error.message : String(error);
  return `Database check failed at ${where}: ${detail}. ${START_HINT}`;
}

export async function checkDatabase(): Promise<CheckResult> {
  let url: string;
  try {
    url = getEnv().DATABASE_URL;
  } catch {
    return {
      ok: false,
      message:
        "DATABASE_URL is missing or not a postgres:// URL. Copy .env.example to .env and keep its placeholder values.",
    };
  }
  const { host, port, pathname } = new URL(url);
  const where = `${host}${port ? "" : ":5432"}${pathname}`;
  const sql = postgres(url, { connect_timeout: 3, max: 1, onnotice: () => {} });
  try {
    await sql`select 1`;
    return { ok: true, message: `Database reachable at ${where}.` };
  } catch (error) {
    return { ok: false, message: describeFailure(error, where) };
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}

async function main() {
  const deadline = Date.now() + (process.argv.includes("--wait") ? 30_000 : 0);
  let result = await checkDatabase();
  while (!result.ok && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    result = await checkDatabase();
  }
  (result.ok ? console.log : console.error)(result.message);
  process.exitCode = result.ok ? 0 : 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  void main();
}
