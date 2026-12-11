import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function loadDotEnv() {
  try {
    process.loadEnvFile(); // .env in the working directory; never overrides variables already set
  } catch {
    // no .env file: rely on the process environment
  }
}

/**
 * Parsed on call, never at import, so the app and the page work with no .env (FR-008a).
 * Throws a ZodError when DATABASE_URL is missing or not a postgres URL.
 */
export function getEnv(): ServerEnv {
  loadDotEnv();
  return serverEnvSchema.parse(process.env);
}

type EnvLike = Record<string, string | undefined>;

function processEnv(): EnvLike {
  loadDotEnv();
  return process.env;
}

/**
 * The GitHub token from the gitignored .env, trimmed, or undefined when missing or empty.
 * Imported only by src/server/github/client.ts (contracts/github-operations.md); the value never
 * goes to the browser, the database, a log or a child process (constitution XIII).
 */
export function getGithubToken(
  env: EnvLike = processEnv(),
): string | undefined {
  const token = env.GITHUB_TOKEN?.trim();
  return token ? token : undefined;
}

export type RuntimeConfig = {
  /** Loopback-only override of the GitHub API base URL, for the fixture stack. */
  githubApiBaseUrl: string | undefined;
  /** True in tests and the fixture stack: no scheduler, sign-in start or notifications. */
  backgroundOff: boolean;
  /** Fixed clock for the fixture stack; honoured only while backgroundOff is true. */
  fixedNow: Date | undefined;
  /** Canned tool results for the fixture stack; honoured only while backgroundOff is true. */
  fixtureToolsPath: string | undefined;
  /** Base URL used in the Windows notification link. */
  sanctumUrl: string;
};

const DEFAULT_SANCTUM_URL = "http://127.0.0.1:3000";

/** Accepts only http://127.0.0.1:<port> or http://localhost:<port> (research R7). */
export function parseLoopbackUrl(
  value: string | undefined,
): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const loopback =
      url.hostname === "127.0.0.1" || url.hostname === "localhost";
    if (url.protocol !== "http:" || !loopback || !url.port) return undefined;
    if (url.pathname !== "/" || url.search || url.hash || url.username) {
      return undefined;
    }
    return `${url.protocol}//${url.host}`;
  } catch {
    return undefined;
  }
}

export function getRuntimeConfig(env: EnvLike = processEnv()): RuntimeConfig {
  const backgroundOff = env.SANCTUM_BACKGROUND === "off";
  const fixed =
    backgroundOff && env.SANCTUM_FIXED_NOW
      ? new Date(env.SANCTUM_FIXED_NOW)
      : undefined;
  return {
    githubApiBaseUrl: parseLoopbackUrl(env.GITHUB_API_BASE_URL),
    backgroundOff,
    fixedNow: fixed && !Number.isNaN(fixed.getTime()) ? fixed : undefined,
    fixtureToolsPath: backgroundOff ? env.SANCTUM_FIXTURE_TOOLS : undefined,
    sanctumUrl: parseLoopbackUrl(env.SANCTUM_URL) ?? DEFAULT_SANCTUM_URL,
  };
}
