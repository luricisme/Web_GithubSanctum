import { z } from "zod";
import { databaseUrl, isDesktop, keys } from "./desktop/bridge"; // relative: scripts load this file from other folders

const serverEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function loadDotEnv() {
  if (isDesktop()) return; // an installed app never reads a .env file (constitution XIII)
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
  return serverEnvSchema.parse({
    DATABASE_URL: databaseUrl() ?? process.env.DATABASE_URL,
  });
}

type EnvLike = Record<string, string | undefined>;

function processEnv(): EnvLike {
  loadDotEnv();
  return process.env;
}

/**
 * Where the keys come from: the desktop shell in the installed app (feature 014), otherwise .env.
 * The shell's keys take the names of the .env variables, so the readers below serve both.
 */
function keyEnv(): EnvLike {
  if (!isDesktop()) return processEnv();
  const { github, jira, zephyr } = keys();
  return {
    SANCTUM_BACKGROUND: process.env.SANCTUM_BACKGROUND,
    GITHUB_TOKEN: github?.token,
    JIRA_BASE_URL: jira?.baseUrl,
    JIRA_EMAIL: jira?.email,
    JIRA_API_TOKEN: jira?.apiToken,
    ZEPHYR_BASE_URL: zephyr?.baseUrl,
    ZEPHYR_ACCESS_KEY: zephyr?.accessKey,
    ZEPHYR_SECRET_KEY: zephyr?.secretKey,
  };
}

/**
 * The GitHub token from the desktop app or the gitignored .env, trimmed, or undefined when missing or empty.
 * Imported only by src/server/github/client.ts (contracts/github-operations.md); the value never
 * goes to the browser, the database, a log or a child process (constitution XIII).
 */
export function getGithubToken(env: EnvLike = keyEnv()): string | undefined {
  const token = env.GITHUB_TOKEN?.trim();
  return token ? token : undefined;
}

/** An `https://` origin with no path, query or credentials; loopback `http` only for the fixture stack. */
export function parseOrigin(
  value: string | undefined,
  allowLoopback: boolean,
  allowPath = false,
): string | undefined {
  if (!value) return undefined;
  if (allowLoopback) {
    const loopback = parseLoopbackUrl(value);
    if (loopback) return loopback;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname) return undefined;
    if (url.search || url.hash) return undefined;
    if (url.username || url.password) return undefined;
    if (url.pathname === "/") return url.origin;
    return allowPath
      ? `${url.origin}${url.pathname.replace(/\/+$/, "")}`
      : undefined;
  } catch {
    return undefined;
  }
}

const trimmed = (value: string | undefined) => {
  const text = value?.trim();
  return text ? text : undefined;
};

export type JiraCredentials = {
  baseUrl: string;
  email: string;
  apiToken: string;
  /** The variable names actually read, so the Setup row can say which ones (never a value). */
  usedNames: string[];
};

/**
 * The Jira values from the desktop app or the gitignored .env (feature 011, constitution XIII), or the NAMES that are missing.
 * `EMAIL` and `API_TOKEN` are read only when the `JIRA_*` name is absent. Imported only by
 * src/server/issues; no value goes to the browser, the database, a log or a child process.
 */
export function getJiraCredentials(
  env: EnvLike = keyEnv(),
): JiraCredentials | { missing: string[] } {
  const loopbackOk = env.SANCTUM_BACKGROUND === "off";
  const baseUrl = parseOrigin(trimmed(env.JIRA_BASE_URL), loopbackOk);
  const primaryEmail = trimmed(env.JIRA_EMAIL);
  const primaryToken = trimmed(env.JIRA_API_TOKEN);
  const email = primaryEmail ?? trimmed(env.EMAIL);
  const apiToken = primaryToken ?? trimmed(env.API_TOKEN);
  const missing = [
    ...(baseUrl ? [] : ["JIRA_BASE_URL"]),
    ...(email ? [] : ["JIRA_EMAIL"]),
    ...(apiToken ? [] : ["JIRA_API_TOKEN"]),
  ];
  if (!baseUrl || !email || !apiToken) return { missing };
  return {
    baseUrl,
    email,
    apiToken,
    usedNames: [
      "JIRA_BASE_URL",
      primaryEmail ? "JIRA_EMAIL" : "EMAIL",
      primaryToken ? "JIRA_API_TOKEN" : "API_TOKEN",
    ],
  };
}

export type ZephyrCredentials = {
  baseUrl: string;
  accessKey: string;
  secretKey: string;
};

/** Both Zephyr keys and a base URL, or null (Zephyr only ever adds test steps). */
export function getZephyrCredentials(
  env: EnvLike = keyEnv(),
): ZephyrCredentials | null {
  const accessKey = trimmed(env.ZEPHYR_ACCESS_KEY);
  const secretKey = trimmed(env.ZEPHYR_SECRET_KEY);
  const baseUrl = parseOrigin(
    trimmed(env.ZEPHYR_BASE_URL),
    env.SANCTUM_BACKGROUND === "off",
    true, // Zephyr Squad Cloud lives under /connect
  );
  if (!accessKey || !secretKey || !baseUrl) return null;
  return { baseUrl, accessKey, secretKey };
}

/** Which services have a complete set of keys; never a value. */
export function savedKeys(): {
  github: boolean;
  jira: boolean;
  zephyr: boolean;
} {
  return {
    github: getGithubToken() !== undefined,
    jira: !("missing" in getJiraCredentials()),
    zephyr: getZephyrCredentials() !== null,
  };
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
