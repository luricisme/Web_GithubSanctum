import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { FIRST_START } from "@/lib/desktop/messages";
import { getEnv } from "@/lib/env";
import { getDb } from "@/server/db/client";
import { appMeta } from "@/server/db/schema";
import { finishFirstStart } from "@/server/keys";
import { isFirstStart } from "../../desktop/postgres";

const db = getDb();
const clear = () => db.delete(appMeta).where(eq(appMeta.key, FIRST_START));

beforeEach(clear);
afterAll(async () => {
  await clear();
  await db.$client.end();
});

it("the shell opens the first-start screen until it was finished or skipped (FR-012)", async () => {
  const url = getEnv().DATABASE_URL;
  expect(await isFirstStart(url)).toBe(true);
  await finishFirstStart();
  await finishFirstStart(); // Finish pressed twice
  expect(await isFirstStart(url)).toBe(false);
});
