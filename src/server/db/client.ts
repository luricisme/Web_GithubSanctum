import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

function createDb() {
  return drizzle(postgres(getEnv().DATABASE_URL), { schema });
}

let db: ReturnType<typeof createDb> | undefined;

/** Created on first use, so importing this module never needs a database. */
export function getDb() {
  db ??= createDb();
  return db;
}
