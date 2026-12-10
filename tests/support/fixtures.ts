import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const FIXTURE_DIR = "tests/fixtures/github";

const PRIVATE_HEADERS = [
  "authorization",
  "cookie",
  "set-cookie",
  "x-github-sso",
];

// Format: specs/001-project-scaffold/contracts/github-transport.md
const fixtureSchema = z.strictObject({
  request: z.strictObject({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    path: z
      .string()
      .regex(/^\/(?!\/)/, "a path under the API base URL, starting with /"),
  }),
  response: z.strictObject({
    status: z.number().int().min(100).max(599),
    headers: z
      .record(z.string(), z.string())
      .refine(
        (h) =>
          !Object.keys(h).some((k) =>
            PRIVATE_HEADERS.includes(k.toLowerCase()),
          ),
        {
          message: `remove private headers (${PRIVATE_HEADERS.join(", ")}) before saving`,
        },
      )
      .default({}),
    body: z.unknown().optional(),
  }),
  recordedAt: z.iso.date(),
  note: z.string().min(1),
});

export type Fixture = z.infer<typeof fixtureSchema>;

/** Loads and validates every fixture; a malformed file fails the run with its name. */
export function loadFixtures(dir: string = FIXTURE_DIR): Fixture[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => {
      let raw: unknown;
      try {
        raw = JSON.parse(readFileSync(join(dir, file), "utf8"));
      } catch (error) {
        throw new Error(
          `Malformed fixture ${file}: ${(error as Error).message}`,
        );
      }
      const result = fixtureSchema.safeParse(raw);
      if (!result.success) {
        throw new Error(
          `Malformed fixture ${file}:\n${z.prettifyError(result.error)}`,
        );
      }
      return result.data;
    });
}
