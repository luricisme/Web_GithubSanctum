import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";

const MAX_BYTES = 5 * 1024 * 1024;

/** Keeps one older file beside the log once it is over 5 MB. */
export function rotate(file: string) {
  try {
    if (statSync(file).size > MAX_BYTES) renameSync(file, `${file}.old`);
  } catch {
    // no log yet, or it is in use: keep writing to it
  }
}

/** Writes lines to a file. Every value `secrets` returns is replaced first (FR-020). Never throws. */
export function createLog(file: string, secrets: () => string[]) {
  mkdirSync(dirname(file), { recursive: true });
  return (text: string) => {
    let line = text.trimEnd();
    for (const secret of secrets())
      if (secret) line = line.replaceAll(secret, "[redacted]");
    try {
      rotate(file);
      appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
    } catch {
      // a full disk must not stop the app
    }
  };
}
