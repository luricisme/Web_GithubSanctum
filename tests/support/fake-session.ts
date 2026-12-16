import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Test helper for the stand-in copilot: the command to inject (never a `.cmd` shim: Node does not run
// one without a shell and the app never uses a shell) and the environment that drives it.

export const FAKE_SCRIPT = resolve("tests/support/fake-copilot.mjs");

export const fakeCommand = () => ({
  file: process.execPath,
  args: [FAKE_SCRIPT],
});

export type FakeRecord = {
  cwd: string;
  argv: string[];
  scenario: string;
  stdin: string | null;
  addDir: string | null;
  promptFile: string | null;
  /** Feature 011: the files under `issues/` beside the prompt while the run was alive. */
  issueFiles: Record<string, string>;
  tokenVarsPresent: string[];
};

const KEYS = [
  "FAKE_COPILOT_SCENARIO",
  "FAKE_COPILOT_VERSION",
  "FAKE_COPILOT_OUT",
  "FAKE_COPILOT_ANSWER_FILE",
  "FAKE_COPILOT_WRITE",
  "FAKE_COPILOT_PIDFILE",
];

export type FakeSession = {
  dir: string;
  out: string;
  pidfile: string;
  record(): FakeRecord | null;
  set(env: Record<string, string>): void;
  restore(): void;
};

/** Point the next runs at a scenario. `restore()` puts the environment back and removes the files. */
export function useFake(
  scenario: string,
  env: Record<string, string> = {},
): FakeSession {
  const saved: Record<string, string | undefined> = {};
  for (const key of KEYS) saved[key] = process.env[key];
  const dir = mkdtempSync(join(tmpdir(), "fake-copilot-"));
  const out = join(dir, "record.json");
  const pidfile = join(dir, "pid");
  const session: FakeSession = {
    dir,
    out,
    pidfile,
    record: () =>
      existsSync(out)
        ? (JSON.parse(readFileSync(out, "utf8")) as FakeRecord)
        : null,
    set(values) {
      for (const [key, value] of Object.entries(values))
        process.env[key] = value;
    },
    restore() {
      for (const key of KEYS) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
      rmSync(dir, { recursive: true, force: true });
    },
  };
  session.set({
    FAKE_COPILOT_SCENARIO: scenario,
    FAKE_COPILOT_OUT: out,
    FAKE_COPILOT_PIDFILE: pidfile,
    ...env,
  });
  return session;
}
