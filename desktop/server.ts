import { utilityProcess, type UtilityProcess } from "electron";
import {
  initSchema,
  requestSchema,
  type InitMessage,
  type Request,
} from "@/lib/desktop/messages";
import { TOKEN_VARIABLES } from "@/lib/desktop/scrubbed-names";
import { freePort } from "./postgres";

// The Next.js server as a child process (contracts/desktop-shell.md, "Bridge").

const READY_LIMIT_MS = 60_000;
const STOP_LIMIT_MS = 5_000;

export type Server = { origin: string; stop(): Promise<void> };

type Options = {
  /** desktop/server-entry.js */
  entry: string;
  /** The folder with the standalone build's server.js. */
  folder: string;
  init: Omit<InitMessage, "type">;
  /** Answers one request with the value its reply schema names. */
  answer(request: Request): Promise<unknown>;
  log(text: string): void;
  /** Called when the server ends without having been told to. */
  onUnexpectedExit(code: number): void;
};

// The whole environment minus the credentials: a hand-picked one breaks Windows programs (research R7).
// DATABASE_URL goes too, so one set for development is never mistaken for the app's own.
function environment(port: number) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) =>
        !TOKEN_VARIABLES.has(name.toUpperCase()) &&
        name.toUpperCase() !== "DATABASE_URL",
    ),
  );
  return {
    ...env,
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    SANCTUM_URL: `http://127.0.0.1:${port}`,
  };
}

function handleRequests(child: UtilityProcess, options: Options) {
  child.on("message", async (raw) => {
    const request = requestSchema.safeParse(raw);
    if (!request.success) return options.log("Unknown message from the server");
    try {
      const result = await options.answer(request.data);
      child.postMessage({ type: "reply", id: request.data.id, result });
    } catch (error) {
      // No answer: the server's own time limit turns this into a failure there.
      options.log(`${request.data.type} failed: ${String(error)}`);
    }
  });
}

export async function startServer(options: Options): Promise<Server> {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const child = utilityProcess.fork(options.entry, [], {
    cwd: options.folder,
    env: environment(port),
    stdio: "pipe",
    serviceName: "GithubSanctum server",
  });
  let ended = false;
  let stopping = false;
  let ready = false;
  const exit = new Promise<void>((done) => {
    child.once("exit", (code) => {
      ended = true;
      done();
      if (ready && !stopping) options.onUnexpectedExit(code);
    });
  });
  child.stdout?.on("data", (data) => options.log(String(data)));
  child.stderr?.on("data", (data) => options.log(String(data)));
  handleRequests(child, options);
  child.postMessage(initSchema.parse({ type: "init", ...options.init }));

  const stop = async () => {
    stopping = true;
    if (ended) return;
    child.kill();
    await Promise.race([
      exit,
      new Promise((done) => setTimeout(done, STOP_LIMIT_MS)),
    ]);
  };

  const deadline = Date.now() + READY_LIMIT_MS;
  while (!ready) {
    // A static file: no database, no GitHub, and outside the session check of src/proxy.ts.
    ready = await fetch(`${origin}/favicon.ico`).then(
      (response) => response.ok,
      () => false,
    );
    if (ready) break;
    if (ended || Date.now() > deadline) {
      await stop();
      throw new Error("The server did not start.");
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  return { origin, stop };
}
