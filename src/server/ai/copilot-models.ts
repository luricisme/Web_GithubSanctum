import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { err, fail, ok, type Result } from "@/lib/ai/failures";
import { QUICK_MS } from "@/lib/ai/limits";
import { parseAcpModels, type ModelList } from "@/lib/ai/models";
import { commonSafetyFlags } from "@/lib/ai/run-args";
import { commandFor, type CopilotCommand } from "@/server/ai/copilot-check";
import { killTree, spawnSafe } from "@/server/ai/process-tree";

// The models Copilot CLI offers this account, read through the Agent Client Protocol (`copilot --acp`,
// JSON-RPC over standard input and output, one message per line): `initialize`, then `session/new`,
// whose result carries `models.availableModels` (live proof L3, specs/005-copilot-cli-spike/evidence.md).
// No prompt is sent, so no model runs and nothing is billed.
//
// This is not a code run: it works in an empty temporary folder with no repository content, with the
// same safety flags as a run, a time limit and a tree kill. Constitution XII names a worktree as the
// working folder of a Copilot run; this deviation is justified in plan.md (Complexity Tracking).

const MAX_BYTES = 2 * 1024 * 1024;

export type ListModelsOptions = {
  /** Tests only: replaces the resolved executable. */
  copilotCommand?: CopilotCommand;
  timeoutMs?: number;
};

type JsonRpc = {
  jsonrpc?: string;
  id?: number | string;
  method?: string;
  result?: unknown;
  error?: { code?: number; message?: string };
};

export async function listModels(
  options: ListModelsOptions = {},
): Promise<Result<ModelList & { source: "acp" }>> {
  const command = commandFor({ copilotCommand: options.copilotCommand });
  if (!command.ok) return command;

  const folder = await mkdtemp(join(tmpdir(), "sanctum-models-"));
  try {
    return await converse(
      command.value.file,
      command.value.prefix,
      folder,
      options.timeoutMs ?? QUICK_MS,
    );
  } finally {
    await rm(folder, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function converse(
  file: string,
  prefix: string[],
  folder: string,
  timeoutMs: number,
): Promise<Result<ModelList & { source: "acp" }>> {
  let child;
  try {
    child = spawnSafe(file, [...prefix, "--acp", ...commonSafetyFlags()], {
      cwd: folder,
    });
  } catch (error) {
    return err(fail("copilot_not_installed", String(error)));
  }

  return new Promise((resolve) => {
    let settled = false;
    let bytes = 0;
    let nextId = 1;
    const pending = new Map<number, (message: JsonRpc) => void>();
    const decoder = new StringDecoder("utf8");
    let lines = "";

    const finish = (result: Result<ModelList & { source: "acp" }>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void killTree(child.pid).finally(() => resolve(result));
    };
    const timer = setTimeout(
      () => finish(err(fail("timeout", `no answer within ${timeoutMs} ms`))),
      timeoutMs,
    );

    const send = (message: Record<string, unknown>) => {
      if (!child.stdin?.writable) return;
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    };
    const request = (method: string, params: unknown): Promise<JsonRpc> =>
      new Promise((resolveRequest) => {
        const id = nextId++;
        pending.set(id, resolveRequest);
        send({ id, method, params });
      });

    const onMessage = (message: JsonRpc) => {
      if (message.method !== undefined && message.id !== undefined) {
        // The agent asked something of us (a permission, a file): this client offers nothing.
        send({
          id: message.id,
          error: { code: -32601, message: "method not supported" },
        });
        return;
      }
      if (typeof message.id === "number") {
        const waiting = pending.get(message.id);
        pending.delete(message.id);
        waiting?.(message);
      }
    };

    child.stdout?.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_BYTES)
        return finish(err(fail("output_too_large", "model list conversation")));
      lines += decoder.write(chunk);
      let at = lines.indexOf("\n");
      while (at >= 0) {
        const line = lines.slice(0, at).trim();
        lines = lines.slice(at + 1);
        at = lines.indexOf("\n");
        if (!line.startsWith("{")) continue;
        try {
          onMessage(JSON.parse(line) as JsonRpc);
        } catch {
          // a line that is not JSON is ignored
        }
      }
    });
    child.stdin?.on("error", () => undefined);
    child.once("error", (error) =>
      finish(
        err(
          fail(
            (error as NodeJS.ErrnoException).code === "ENOENT"
              ? "copilot_not_installed"
              : "copilot_failed",
            String(error),
          ),
        ),
      ),
    );
    child.once("close", (code) =>
      finish(
        err(
          fail(
            "copilot_failed",
            `copilot --acp ended (exit ${code ?? "unknown"}) before it answered`,
          ),
        ),
      ),
    );

    void (async () => {
      const init = await request("initialize", {
        protocolVersion: 1,
        clientCapabilities: {},
      });
      if (init.error) return finish(err(classifyError(init.error.message)));
      const session = await request("session/new", {
        cwd: folder,
        mcpServers: [],
      });
      if (session.error)
        return finish(err(classifyError(session.error.message)));
      const parsed = parseAcpModels(session.result);
      finish(
        parsed.ok ? ok({ ...parsed.value, source: "acp" as const }) : parsed,
      );
    })();
  });
}

function classifyError(message: string | undefined) {
  const text = message ?? "unknown error";
  return /auth|log ?in|sign ?in|credential/i.test(text)
    ? fail("copilot_not_signed_in", text)
    : fail("copilot_failed", text);
}
