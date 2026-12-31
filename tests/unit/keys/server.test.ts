import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getGithubToken,
  getJiraCredentials,
  getZephyrCredentials,
  savedKeys,
} from "@/lib/env";
import { removeKeys, saveKeys } from "@/server/keys";
import { installBridge, removeBridge } from "../../support/desktop-bridge";

// Replacing and removing (feature 014, user story 3): what was saved stays in use until the shell
// has really changed it. The checks themselves are in tests/contract/keys-check.test.ts.

const github = vi.hoisted(() => vi.fn());
vi.mock("@/server/connections/github", () => ({ checkGithub: github }));
vi.mock("@/server/connections/jira", () => ({ checkJira: vi.fn() }));

const OLD = "fixture-key-old";
const NEW = {
  service: "github" as const,
  value: { token: "fixture-key-new" },
};
const KEYS = {
  version: 1 as const,
  github: { token: OLD },
  jira: {
    baseUrl: "https://jira.example.invalid",
    email: "reviewer@example.invalid",
    apiToken: "fixture-key-jira",
  },
  zephyr: {
    baseUrl: "https://zephyr.example.invalid/connect",
    accessKey: "fixture-key-access",
    secretKey: "fixture-key-secret",
  },
};

let shell: ReturnType<typeof installBridge>;
beforeEach(() => {
  shell = installBridge({ keys: KEYS });
  github.mockResolvedValue({
    kind: "connected",
    login: "octo-dev",
    extraScopes: [],
  });
});
afterEach(removeBridge);

/** Runs `work` with a shell that answers `result`. */
async function answered<T>(work: Promise<T>, result: unknown): Promise<T> {
  await vi.waitFor(() => expect(shell.sent).toHaveLength(1));
  shell.reply(shell.sent[0], result);
  return work;
}

describe("replacing", () => {
  it("uses the new key from the next read on", async () => {
    await answered(saveKeys(NEW), { ok: true });
    expect(getGithubToken()).toBe("fixture-key-new");
  });

  it("keeps the old key when the new one is refused, and asks the shell nothing", async () => {
    github.mockResolvedValue({ kind: "token_rejected" });
    expect(await saveKeys(NEW)).toEqual({ kind: "token_rejected" });
    expect(shell.sent).toEqual([]);
    expect(getGithubToken()).toBe(OLD);
  });

  it("keeps the old key when the new one could not be written", async () => {
    const failed = { ok: false, reason: "write_failed" };
    expect(await answered(saveKeys(NEW), failed)).toEqual({
      kind: "write_failed",
    });
    expect(getGithubToken()).toBe(OLD);
  });
});

describe("removing", () => {
  it("takes the key out of use at once", async () => {
    expect(await answered(removeKeys("github"), { ok: true })).toBe(true);
    expect(shell.sent[0]).toMatchObject({
      type: "saveKeys",
      save: { service: "github", value: null },
    });
    expect(getGithubToken()).toBeUndefined();
    expect(savedKeys()).toEqual({ github: false, jira: true, zephyr: true });
  });

  it("keeps the key in use when the shell could not remove it", async () => {
    const failed = { ok: false, reason: "write_failed" };
    expect(await answered(removeKeys("github"), failed)).toBe(false);
    expect(getGithubToken()).toBe(OLD);
  });

  it("Jira leaves Zephyr saved, and issues are not loaded without Jira", async () => {
    await answered(removeKeys("jira"), { ok: true });
    expect(getJiraCredentials()).toHaveProperty("missing");
    expect(savedKeys()).toEqual({ github: true, jira: false, zephyr: true });
    expect(getZephyrCredentials()).not.toBeNull();
  });
});
