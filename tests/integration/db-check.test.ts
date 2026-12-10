import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";

const tsxCli = resolve("node_modules/tsx/dist/cli.mjs");
const script = resolve("scripts/db-check.ts");

/** Runs db:check in an empty folder, so no local .env is picked up. */
function runCheck(databaseUrl: string | undefined) {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  if (databaseUrl) env.DATABASE_URL = databaseUrl;
  const cwd = mkdtempSync(join(tmpdir(), "db-check-"));
  const started = Date.now();
  return new Promise<{ code: number; output: string; ms: number }>((done) => {
    execFile(
      process.execPath,
      [tsxCli, script],
      { cwd, env, timeout: 15_000 },
      (error, stdout, stderr) => {
        done({
          code: error ? Number(error.code ?? 1) : 0,
          output: stdout + stderr,
          ms: Date.now() - started,
        });
      },
    );
  });
}

it("fails fast with the start commands when nothing listens (FR-008)", async () => {
  const result = await runCheck("postgres://sanctum:x@127.0.0.1:1/sanctum");
  expect(result.code).not.toBe(0);
  expect(result.ms).toBeLessThan(5_000);
  expect(result.output).toContain("npm run db:up");
  expect(result.output).toContain("podman machine start");
});

it("tells you to copy .env.example when DATABASE_URL is unset (FR-008)", async () => {
  const result = await runCheck(undefined);
  expect(result.code).not.toBe(0);
  expect(result.output).toContain("Copy .env.example to .env");
});
