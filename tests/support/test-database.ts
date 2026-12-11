import postgres from "postgres";
import { getEnv } from "../../src/lib/env";

/**
 * Creates the named database next to the one in DATABASE_URL if it is missing and returns its URL.
 * Tests and the fixture stack use their own databases so they never touch the settings, fetch
 * history or pull requests of the database the app itself uses.
 */
export async function ensureDatabase(name: string): Promise<string> {
  const url = new URL(getEnv().DATABASE_URL);
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`create database "${name}"`);
  } catch (error) {
    // 42P04: it already exists, which is fine.
    if ((error as { code?: string }).code !== "42P04") throw error;
  } finally {
    await admin.end({ timeout: 1 });
  }
  url.pathname = `/${name}`;
  return url.toString();
}
