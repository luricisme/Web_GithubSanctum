import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { KeySet } from "@/lib/desktop/messages";
import { readKeys, writeKeys, type Encryption } from "../../../desktop/keys";

let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "sanctum-keys-"));
  file = join(folder, "keys.bin");
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const flip = (data: Buffer) => Buffer.from(data.map((byte) => byte ^ 0xff));
const working: Encryption = {
  available: async () => true,
  encrypt: async (text) => flip(Buffer.from(text)),
  decrypt: async (data) => flip(data).toString(),
};
const saved: KeySet = { version: 1, github: { token: "fixture-key-github" } };

it("has no keys, and is not unreadable, before the first save", async () => {
  expect(await readKeys(file, working)).toEqual({
    keys: { version: 1 },
    unreadable: false,
  });
});

it("reads back what it wrote, and the file does not show it", async () => {
  expect(await writeKeys(file, saved, working)).toEqual({ ok: true });
  expect(readFileSync(file).includes("fixture-key-github")).toBe(false);
  expect(existsSync(`${file}.part`)).toBe(false);
  expect(await readKeys(file, working)).toEqual({
    keys: saved,
    unreadable: false,
  });
});

it("keeps the old file when encryption is not available or fails", async () => {
  await writeKeys(file, saved, working);
  const before = readFileSync(file);
  for (const broken of [
    { ...working, available: async () => false },
    { ...working, encrypt: () => Promise.reject(new Error("no")) },
  ])
    expect(await writeKeys(file, { version: 1 }, broken)).toEqual({
      ok: false,
      reason: "encryption_unavailable",
    });
  expect(readFileSync(file)).toEqual(before);
  expect(existsSync(`${file}.part`)).toBe(false);
});

it("keeps the old file when the write fails", async () => {
  await writeKeys(file, saved, working);
  const before = readFileSync(file);
  mkdirSync(`${file}.part`); // a folder in the way makes the write fail
  expect(await writeKeys(file, { version: 1 }, working)).toEqual({
    ok: false,
    reason: "write_failed",
  });
  expect(readFileSync(file)).toEqual(before);
});

it("reports a file it cannot decrypt or understand and leaves it alone", async () => {
  const bad = flip(Buffer.from('{"version":2}'));
  writeFileSync(file, bad);
  const refuses = { ...working, decrypt: () => Promise.reject(new Error()) };
  for (const encryption of [working, refuses])
    expect(await readKeys(file, encryption)).toEqual({
      keys: { version: 1 },
      unreadable: true,
    });
  expect(readFileSync(file)).toEqual(bad);
});
