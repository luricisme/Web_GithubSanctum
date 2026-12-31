import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import {
  busySchema,
  fromShellSchema,
  initSchema,
  keySetSchema,
  NO_KEYS,
  replySchemas,
  requestSchema,
  type InitMessage,
  type KeySet,
  type Reply,
  type Request,
  type SaveKeys,
} from "./messages";

// How the web app sees the desktop shell (feature 014). Server only: in a browser `isDesktop()` is
// always false, so a client component gets the answer as a prop. Everything lives on globalThis,
// because the page, action, proxy and instrumentation bundles each load their own copy of this file.

type Bridge = {
  /** The shell's first message as it arrived; `state` is the parsed copy, whose keys change. */
  init: unknown;
  state?: InitMessage;
  post(message: unknown): void;
  listen(listener: (message: unknown) => void): void;
};
type Simulated = { changedAt: number; keys: KeySet };

const REAL = Symbol.for("githubsanctum.desktop");
const SIMULATED = Symbol.for("githubsanctum.desktop.simulated");
const store = globalThis as {
  [REAL]?: Bridge;
  [SIMULATED]?: Simulated;
};

const ANSWER_TIMEOUT_MS = 10_000;

function real(): (Bridge & { state: InitMessage }) | undefined {
  const bridge = store[REAL];
  if (!bridge) return undefined;
  bridge.state ??= initSchema.parse(bridge.init);
  return bridge as Bridge & { state: InitMessage };
}

// The fixture stack has no shell. While tests/e2e/helpers/stack.ts keeps this file, the app behaves
// as in the desktop app: keys live in memory and start again from the file when it is rewritten.
const OVERRIDE = resolve("tests/support/fixture-desktop.override.json");

function simulated(): Simulated | undefined {
  if (process.env.SANCTUM_BACKGROUND !== "off" || !existsSync(OVERRIDE))
    return undefined;
  const changedAt = statSync(OVERRIDE).mtimeMs;
  if (store[SIMULATED]?.changedAt !== changedAt)
    store[SIMULATED] = {
      changedAt,
      keys: keySetSchema.parse(JSON.parse(readFileSync(OVERRIDE, "utf8"))),
    };
  return store[SIMULATED];
}

export function isDesktop(): boolean {
  return Boolean(real() ?? simulated());
}

/** The saved keys; none outside the desktop app. Read only by src/lib/env.ts. */
export function keys(): KeySet {
  return real()?.state.keys ?? simulated()?.keys ?? NO_KEYS;
}

/** Undefined outside the desktop app and in the fixture stack, which has its own database. */
export function databaseUrl(): string | undefined {
  return real()?.state.databaseUrl;
}

/** Where the user's data is; undefined outside the desktop app. */
export function dataFolder(): string | undefined {
  return (
    real()?.state.dataDir ??
    (simulated() && "C:\\Users\\you\\AppData\\Local\\GithubSanctum\\data")
  );
}

/** The installed program; undefined outside the desktop app. */
export function exePath(): string | undefined {
  return real()?.state.exePath;
}

/** The value every request must carry (src/proxy.ts); undefined when nothing is to be checked. */
export function session(): string | undefined {
  return real()?.state.session;
}

type Unsent = Request extends infer R
  ? R extends Request
    ? Omit<R, "id">
    : never
  : never;

/** Asks the shell and waits for its answer. Rejects without the desktop app or after 10 s. */
export function send<T extends Request["type"]>(
  request: Extract<Unsent, { type: T }>,
): Promise<Reply<T>> {
  const bridge = real();
  if (!bridge) return Promise.reject(new Error("Not in the desktop app."));
  const message = requestSchema.parse({ ...request, id: crypto.randomUUID() });
  return new Promise((done, fail) => {
    const waiting = pending(bridge);
    const timer = setTimeout(() => {
      waiting.delete(message.id);
      fail(new Error(`The desktop app did not answer "${message.type}".`));
    }, ANSWER_TIMEOUT_MS);
    waiting.set(message.id, (result) => {
      clearTimeout(timer);
      const answer = replySchemas[message.type].safeParse(result);
      if (answer.success) done(answer.data as Reply<T>);
      else fail(new Error(`Unreadable answer to "${message.type}".`));
    });
    bridge.post(message);
  });
}

type Waiting = Map<string, (result: unknown) => void>;
const waitingFor = new WeakMap<Bridge, Waiting>();

function pending(bridge: Bridge): Waiting {
  let waiting = waitingFor.get(bridge);
  if (!waiting) {
    const created: Waiting = new Map();
    waitingFor.set(bridge, created);
    bridge.listen((raw) => {
      const message = fromShellSchema.safeParse(raw);
      if (!message.success || message.data.type !== "reply") return;
      // Another bundle's copy of this file may have asked; its ids are not in this map.
      const answer = created.get(message.data.id);
      created.delete(message.data.id);
      answer?.(message.data.result);
    });
    waiting = created;
  }
  return waiting;
}

/** Answers the shell when it asks, before quitting, what is still running. */
export function answerBusy(running: () => string[]): void {
  const bridge = real();
  bridge?.listen((raw) => {
    const message = fromShellSchema.safeParse(raw);
    if (!message.success || message.data.type !== "busy?") return;
    const { id } = message.data;
    bridge.post(busySchema.parse({ type: "busy", id, running: running() }));
  });
}

/** Shows the data folder in File Explorer; the fixture stack has no shell to do it. */
export async function openDataFolder(): Promise<void> {
  if (real() || !simulated()) await send({ type: "openDataFolder" });
}

/** Saves or removes one service's keys. The server's own copy changes only after the shell's `ok`. */
export async function saveKeys(save: SaveKeys): Promise<Reply<"saveKeys">> {
  const target = real()?.state ?? simulated();
  const answer: Reply<"saveKeys"> =
    !real() && target ? { ok: true } : await send({ type: "saveKeys", save });
  if (answer.ok && target)
    target.keys = keySetSchema.parse({
      ...target.keys,
      [save.service]: save.value ?? undefined,
    });
  return answer;
}
