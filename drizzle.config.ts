import { defineConfig } from "drizzle-kit";
import { getEnv } from "./src/lib/env";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: getEnv().DATABASE_URL },
});
