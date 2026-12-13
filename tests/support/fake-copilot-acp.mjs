// The `copilot --acp` half of the stand-in CLI: JSON-RPC 2.0 over standard input and output, one message
// per line, shaped like the real exchange of live proof L3 (initialize, then session/new whose result
// carries models.availableModels and models.currentModelId). Scenarios: acp-models (default),
// acp-bad-shape, acp-silent, acp-exit, acp-error, acp-error-auth, acp-agent-request.

import { readFileSync, writeFileSync } from "node:fs";

const scenario = process.env.FAKE_COPILOT_SCENARIO ?? "acp-models";
if (process.env.FAKE_COPILOT_PIDFILE)
  writeFileSync(process.env.FAKE_COPILOT_PIDFILE, String(process.pid));
if (process.env.FAKE_COPILOT_OUT)
  writeFileSync(
    process.env.FAKE_COPILOT_OUT,
    JSON.stringify({
      argv: process.argv.slice(2),
      cwd: process.cwd(),
      scenario,
    }),
  );

if (scenario === "acp-exit") process.exit(5);

const models = process.env.FAKE_COPILOT_MODELS_FILE
  ? JSON.parse(readFileSync(process.env.FAKE_COPILOT_MODELS_FILE, "utf8"))
  : {
      availableModels: [
        { modelId: "auto", name: "Auto", description: "Let Copilot pick" },
        {
          modelId: "auto",
          name: "Auto",
          description: "Auto",
          _meta: { copilotUsage: "1x", copilotEnablement: "enabled" },
        },
        {
          modelId: "m-1",
          name: "Model One",
          description: "Versatile",
          _meta: { copilotUsage: "1x", copilotEnablement: "enabled" },
        },
        {
          modelId: "m-2",
          name: "Model Two",
          description: "Powerful",
          _meta: { copilotUsage: "15x", copilotEnablement: "disabled" },
        },
      ],
      currentModelId: "m-1",
    };

const send = (message) =>
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
let waitingForPermission = null;

function respondSessionNew(id) {
  send({
    method: "session/update",
    params: {
      sessionId: "s",
      update: {
        sessionUpdate: "available_commands_update",
        availableCommands: [],
      },
    },
  });
  if (scenario === "acp-error")
    return send({ id, error: { code: -32603, message: "Internal error" } });
  if (scenario === "acp-error-auth")
    return send({
      id,
      error: {
        code: -32000,
        message: "Authentication required: run copilot login",
      },
    });
  if (scenario === "acp-bad-shape")
    return send({ id, result: { sessionId: "s" } });
  send({
    id,
    result: { sessionId: "s", models, configOptions: [], modes: {} },
  });
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let at = buffer.indexOf("\n");
  while (at >= 0) {
    const line = buffer.slice(0, at).trim();
    buffer = buffer.slice(at + 1);
    at = buffer.indexOf("\n");
    if (!line) continue;
    const message = JSON.parse(line);
    if (scenario === "acp-silent") continue;
    if (message.id === 99 && waitingForPermission !== null) {
      respondSessionNew(waitingForPermission);
      waitingForPermission = null;
    } else if (message.method === "initialize") {
      send({
        id: message.id,
        result: {
          protocolVersion: 1,
          agentInfo: { name: "Copilot", version: "1.0.125" },
          authMethods: [],
        },
      });
    } else if (message.method === "session/new") {
      if (scenario === "acp-agent-request") {
        waitingForPermission = message.id;
        send({ id: 99, method: "session/request_permission", params: {} });
      } else respondSessionNew(message.id);
    }
  }
});
