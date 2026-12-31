import type { InitMessage } from "../../src/lib/desktop/messages";

const KEY = Symbol.for("githubsanctum.desktop");

/** Stands in for desktop/server-entry.js and the shell behind it. */
export function installBridge(init: Partial<InitMessage> = {}) {
  const sent: { id: string }[] = [];
  const listeners: ((message: unknown) => void)[] = [];
  const deliver = (message: unknown) => listeners.forEach((l) => l(message));
  (globalThis as Record<symbol, unknown>)[KEY] = {
    init: {
      type: "init",
      databaseUrl: "postgres://u:fixture-pass@127.0.0.1:5000/db",
      keys: { version: 1 },
      session: "fixture-session",
      exePath: "C:\\Apps\\GithubSanctum.exe",
      dataDir: "C:\\Data",
      ...init,
    },
    post: (message: { id: string }) => sent.push(message),
    listen: (listener: (message: unknown) => void) => listeners.push(listener),
  };
  return {
    sent,
    deliver,
    reply: ({ id }: { id: string }, result: unknown) =>
      deliver({ type: "reply", id, result }),
  };
}

export function removeBridge() {
  delete (globalThis as Record<symbol, unknown>)[KEY];
}
