import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { appMeta } from "@/server/db/schema";

const db = getDb();
const migrationsFolder = "drizzle";

async function snapshot() {
  const applied = await db.execute(
    sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
  );
  const rows = await db.select().from(appMeta);
  return { applied: applied[0].n, rows };
}

afterAll(async () => {
  await db.$client.end();
});

it("creates app_meta with exactly the baseline marker row (FR-007)", async () => {
  await migrate(db, { migrationsFolder });
  const rows = await db.select().from(appMeta);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ key: "schema_marker", value: "baseline" });
});

it("applies nothing on a second run and leaves the data unchanged (FR-007)", async () => {
  await migrate(db, { migrationsFolder });
  const before = await snapshot();
  await migrate(db, { migrationsFolder });
  const after = await snapshot();
  expect(after).toEqual(before);
});
