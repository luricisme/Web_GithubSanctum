import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { checkDatabase } from "../../scripts/db-check";
import { ensureDatabase } from "../support/test-database";

const TEST_DATABASE = "sanctum_test";

/**
 * One clear message when the database is down, instead of a timeout per test. The tests then run
 * against their own database (`sanctum_test`, created here if missing) so they never touch the
 * settings, fetch history or pull requests of the database the app itself uses.
 */
export default async function setup() {
  const result = await checkDatabase();
  if (!result.ok)
    throw new Error(`Integration tests need the database. ${result.message}`);

  const url = await ensureDatabase(TEST_DATABASE);
  // Worker processes started after this inherit it; .env never overrides an existing variable.
  process.env.DATABASE_URL = url;

  // Bring the test database to the current schema, so no test depends on another test's order.
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  } finally {
    await client.end({ timeout: 1 });
  }
}
