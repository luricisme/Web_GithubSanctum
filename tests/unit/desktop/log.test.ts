import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createLog } from "../../../desktop/log";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "sanctum-log-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

it("never writes a secret, also one that was saved later", () => {
  const file = join(folder, "logs", "app.log");
  const secrets = ["fixture-pass"];
  const log = createLog(file, () => secrets);
  log("postgres://u:fixture-pass@127.0.0.1");
  secrets.push("fixture-key-github");
  log("token fixture-key-github and fixture-key-github");
  const text = readFileSync(file, "utf8");
  expect(text).not.toMatch(/fixture-(pass|key)/);
  expect(text.match(/\[redacted\]/g)).toHaveLength(3);
});

it("starts a new file after 5 MB and keeps the one before", () => {
  const file = join(folder, "app.log");
  writeFileSync(file, "x".repeat(5 * 1024 * 1024 + 1));
  createLog(file, () => [])("next");
  expect(existsSync(`${file}.old`)).toBe(true);
  expect(readFileSync(file, "utf8")).toMatch(/next\n$/);
});
