import { checkDatabase } from "../../scripts/db-check";

/** One clear message when the database is down, instead of a timeout per test. */
export default async function setup() {
  const result = await checkDatabase();
  if (!result.ok)
    throw new Error(`Integration tests need the database. ${result.message}`);
}
