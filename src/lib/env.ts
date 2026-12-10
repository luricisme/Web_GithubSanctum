import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parsed on call, never at import, so the app and the page work with no .env (FR-008a).
 * Throws a ZodError when DATABASE_URL is missing or not a postgres URL.
 */
export function getEnv(): ServerEnv {
  try {
    process.loadEnvFile(); // .env in the working directory; never overrides variables already set
  } catch {
    // no .env file: rely on the process environment
  }
  return serverEnvSchema.parse(process.env);
}
