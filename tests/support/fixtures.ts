import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const FIXTURE_DIR = "tests/fixtures/github";

const PRIVATE_HEADERS = ["authorization", "cookie", "set-cookie"];

// Format: specs/001-project-scaffold/contracts/github-transport.md, extended by
// specs/003-github-connection-inbox/contracts/github-operations.md ("Fixtures and contract tests"):
// `operation` and `variables` match a GraphQL request, `query` matches URL parameters.
const fixtureSchema = z.strictObject({
  request: z.strictObject({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    path: z
      .string()
      .regex(/^\/(?!\/)/, "a path under the API base URL, starting with /"),
    operation: z.string().min(1).optional(),
    variables: z.record(z.string(), z.unknown()).optional(),
    query: z.record(z.string(), z.string()).optional(),
  }),
  // `later` fixtures answer only while the fixture server (or a test) is in the `later` variant,
  // and then win over the plain fixture for the same request (feature 004: a second round of data).
  variant: z.literal("later").optional(),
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
export type FixtureVariant = "plain" | "later";

/** A stable identity for a fixture request, to reject two files that answer the same request. */
function fixtureKey(fixture: Fixture): string {
  const { request } = fixture;
  return JSON.stringify([
    fixture.variant ?? "plain",
    request.method,
    request.path,
    request.operation ?? null,
    request.variables ?? null,
    request.query ?? null,
  ]);
}

/** Loads and validates every fixture; a malformed file fails the run with its name. */
export function loadFixtures(dir: string = FIXTURE_DIR): Fixture[] {
  const seen = new Map<string, string>();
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
      const key = fixtureKey(result.data);
      const earlier = seen.get(key);
      if (earlier) {
        throw new Error(
          `Malformed fixture ${file}: it answers the same request as ${earlier}`,
        );
      }
      seen.set(key, file);
      return result.data;
    });
}

/** What a test or the fixture server received: the parts a fixture can match on. */
export type IncomingRequest = {
  method: string;
  path: string;
  search: URLSearchParams;
  /** The parsed JSON body of a GraphQL request, when there is one. */
  graphql?: {
    operationName?: string;
    variables?: Record<string, unknown>;
    query?: string;
  };
};

/**
 * Reads a GraphQL request body. Octokit sends `{ query, variables }` without `operationName`, so
 * the operation name is taken from the document (`query InboxSearch(...)`).
 */
export function parseGraphqlBody(body: unknown): IncomingRequest["graphql"] {
  if (!body || typeof body !== "object") return undefined;
  const { query, operationName, variables } = body as {
    query?: unknown;
    operationName?: unknown;
    variables?: unknown;
  };
  const text = typeof query === "string" ? query : undefined;
  const name =
    typeof operationName === "string"
      ? operationName
      : text
        ? /\b(?:query|mutation|subscription)\s+(\w+)/.exec(text)?.[1]
        : undefined;
  return {
    operationName: name,
    variables:
      variables && typeof variables === "object"
        ? (variables as Record<string, unknown>)
        : {},
    query: text,
  };
}

/** True when the document is a read-only `query` (never a mutation or a subscription). */
export function isReadOnlyGraphql(query: string | undefined): boolean {
  return typeof query === "string" && /^\s*query\b/.test(query);
}

function isSubset(
  expected: Record<string, unknown>,
  actual: Record<string, unknown> | undefined,
): boolean {
  return Object.entries(expected).every(
    ([key, value]) =>
      actual !== undefined &&
      JSON.stringify(actual[key] ?? null) === JSON.stringify(value),
  );
}

/**
 * The fixture that answers a request: method and path must match; a fixture that names an
 * operation, variables or query parameters needs them all to match too. The most specific
 * matching fixture wins; in the `later` variant a `later` fixture wins over a plain one with the
 * same specificity, and in the plain variant `later` fixtures are ignored.
 */
export function matchFixture(
  fixtures: Fixture[],
  incoming: IncomingRequest,
  variant: FixtureVariant = "plain",
): Fixture | undefined {
  const specificity = (f: Fixture) =>
    (f.request.operation ? 1 : 0) +
    Object.keys(f.request.variables ?? {}).length +
    Object.keys(f.request.query ?? {}).length;
  const rank = (f: Fixture) =>
    specificity(f) * 2 + (f.variant === "later" ? 1 : 0);
  return fixtures
    .filter((f) => {
      if (f.variant === "later" && variant !== "later") return false;
      const r = f.request;
      if (r.method !== incoming.method.toUpperCase()) return false;
      if (r.path !== incoming.path) return false;
      if (r.operation && r.operation !== incoming.graphql?.operationName) {
        return false;
      }
      if (r.variables && !isSubset(r.variables, incoming.graphql?.variables)) {
        return false;
      }
      if (
        r.query &&
        !Object.entries(r.query).every(
          ([key, value]) => incoming.search.get(key) === value,
        )
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => rank(b) - rank(a))[0];
}

/** The text used when nothing matches (also the unit-test failure message). */
export function describeRequest(incoming: IncomingRequest): string {
  const operation = incoming.graphql?.operationName;
  const search = incoming.search.toString();
  return `${incoming.method} ${incoming.path}${operation ? ` (${operation})` : ""}${search ? `?${search}` : ""}`;
}
