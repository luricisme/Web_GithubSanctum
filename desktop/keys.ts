import { readFile, rename, writeFile } from "node:fs/promises";
import { keySetSchema, NO_KEYS, type KeySet } from "@/lib/desktop/messages";

// keys.bin (specs/014-desktop-app/data-model.md, "Saved key set").

/** Electron's `safeStorage`; tests pass a stand-in. */
export type Encryption = {
  available(): Promise<boolean>;
  encrypt(text: string): Promise<Buffer>;
  decrypt(data: Buffer): Promise<string>;
};

export type ReadKeys = {
  keys: KeySet;
  /** The file is there but cannot be used, for example after a copy to another account. */
  unreadable: boolean;
};

export async function readKeys(
  file: string,
  encryption: Encryption,
): Promise<ReadKeys> {
  let data: Buffer;
  try {
    data = await readFile(file);
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    return { keys: NO_KEYS, unreadable: !missing };
  }
  try {
    const text = await encryption.decrypt(data);
    return { keys: keySetSchema.parse(JSON.parse(text)), unreadable: false };
  } catch {
    return { keys: NO_KEYS, unreadable: true };
  }
}

export type WriteKeys =
  | { ok: true }
  | { ok: false; reason: "encryption_unavailable" | "write_failed" };

/** Written beside the file and renamed, so an interrupted or failed write leaves the old keys. */
export async function writeKeys(
  file: string,
  keys: KeySet,
  encryption: Encryption,
): Promise<WriteKeys> {
  let data: Buffer;
  try {
    if (!(await encryption.available()))
      return { ok: false, reason: "encryption_unavailable" };
    data = await encryption.encrypt(JSON.stringify(keySetSchema.parse(keys)));
  } catch {
    return { ok: false, reason: "encryption_unavailable" };
  }
  try {
    await writeFile(`${file}.part`, data);
    await rename(`${file}.part`, file);
    return { ok: true };
  } catch {
    return { ok: false, reason: "write_failed" };
  }
}
