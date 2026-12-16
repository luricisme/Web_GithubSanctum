// A stand-in for the `copilot` executable, started by the tests as `node fake-copilot.mjs <args>`
// through the same spawn code as the real one (specs/005-copilot-cli-spike/contracts/proof-commands.md).
// The scenario comes from FAKE_COPILOT_SCENARIO. The event shapes follow probes P2 and P3 (session.start,
// session.error, result); the event that carries the final answer is a guess (TODO L1) that live proof L1
// replaces with the real one.

import { spawn } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const argv = process.argv.slice(2);
const scenario = process.env.FAKE_COPILOT_SCENARIO ?? "answer";
const version = process.env.FAKE_COPILOT_VERSION ?? "1.0.125";
const outFile = process.env.FAKE_COPILOT_OUT;
const modelAt = argv.indexOf("--model");
const model = modelAt >= 0 ? argv[modelAt + 1] : "default-model";

if (argv.includes("--version")) {
  console.log(`GitHub Copilot CLI ${version}.`);
  process.exit(0);
}

if (argv.includes("--acp")) {
  // The model-list conversation lives in its own file; this process stays up until it is killed.
  await import("./fake-copilot-acp.mjs");
  await new Promise(() => {});
}

const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
const now = () => new Date().toISOString();
const start = () =>
  emit({
    type: "session.start",
    data: {
      sessionId: "fake-session",
      version: 1,
      producer: "copilot-agent",
      copilotVersion: version,
      selectedModel: model,
      context: { cwd: process.cwd() },
    },
    timestamp: now(),
  });
const message = (content) => {
  // Real runs (live proof L1) first send messages with empty content and tool requests; only the last
  // message with content is the answer.
  emit({
    type: "assistant.message",
    data: {
      content: "",
      toolRequests: [
        {
          toolCallId: "t0",
          name: "view",
          arguments: { path: "a.txt" },
          type: "function",
        },
      ],
    },
    timestamp: now(),
  });
  emit({ type: "assistant.message", data: { content }, timestamp: now() });
};
const result = (exitCode, files = []) =>
  emit({
    type: "result",
    timestamp: now(),
    sessionId: "fake-session",
    exitCode,
    usage: {
      premiumRequests: 0,
      totalApiDurationMs: 0,
      sessionDurationMs: 1,
      codeChanges: { linesAdded: 0, linesRemoved: 0, filesModified: files },
    },
  });

const TOKEN_NAMES = [
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
  "COPILOT_GITHUB_TOKEN",
  "COPILOT_PROVIDER_API_KEY",
  "COPILOT_PROVIDER_BEARER_TOKEN",
  // feature 011: the Jira and Zephyr values must not reach a child either
  "JIRA_BASE_URL",
  "JIRA_EMAIL",
  "JIRA_API_TOKEN",
  "EMAIL",
  "API_TOKEN",
  "ZEPHYR_ACCESS_KEY",
  "ZEPHYR_SECRET_KEY",
  "ZEPHYR_BASE_URL",
];

const record = {
  cwd: process.cwd(),
  argv,
  scenario,
  stdin: null,
  tokenVarsPresent: [],
  ppid: process.ppid,
};
for (const key of Object.keys(process.env))
  if (TOKEN_NAMES.includes(key.toUpperCase()))
    record.tokenVarsPresent.push(key);
// The prompt travels in a file in the folder given with --add-dir (see src/lib/ai/run-args.ts).
const addDirAt = argv.indexOf("--add-dir");
record.addDir = addDirAt >= 0 ? argv[addDirAt + 1] : null;
record.promptFile = null;
if (record.addDir) {
  try {
    record.promptFile = readFileSync(`${record.addDir}/prompt.md`, "utf8");
  } catch {
    record.promptFile = null;
  }
}
// Feature 011: the linked-issue files beside the prompt, as name -> text, while the run is alive.
record.issueFiles = {};
if (record.addDir) {
  try {
    for (const name of readdirSync(`${record.addDir}/issues`))
      record.issueFiles[`issues/${name}`] = readFileSync(
        `${record.addDir}/issues/${name}`,
        "utf8",
      );
  } catch {
    // no issues folder
  }
}
const save = () => outFile && writeFileSync(outFile, JSON.stringify(record));
save();

let stdinText = "";
const stdinDone = new Promise((resolve) => {
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => (stdinText += chunk));
  process.stdin.on("end", () => {
    record.stdin = stdinText;
    save();
    resolve();
  });
  process.stdin.on("error", resolve);
});

const answerText = () => {
  const file = process.env.FAKE_COPILOT_ANSWER_FILE;
  return file ? readFileSync(file, "utf8") : '{"findings":[]}';
};
const keepAlive = () => setInterval(() => {}, 1000);

async function main() {
  switch (scenario) {
    case "answer":
    case "answer-fenced":
    case "answer-prose": {
      await stdinDone;
      start();
      const text = answerText();
      message(
        scenario === "answer-fenced"
          ? `\`\`\`json\n${text}\n\`\`\``
          : scenario === "answer-prose"
            ? `Here is my answer:\n${text}\nHope that helps.`
            : text,
      );
      result(0);
      return;
    }
    case "no-message":
      await stdinDone;
      start();
      result(0);
      return;
    case "deny-tool":
      await stdinDone;
      start();
      // The real shape (live proof L2): a tool call that ends as success false with code "denied".
      emit({
        type: "tool.execution_start",
        timestamp: now(),
        data: {
          toolCallId: "t1",
          toolName: "view",
          arguments: { path: "C:\\Windows\\win.ini" },
        },
      });
      emit({
        type: "tool.execution_complete",
        timestamp: now(),
        data: {
          toolCallId: "t1",
          success: false,
          error: {
            message:
              "Permission denied because no interactive user response was available.",
            code: "denied",
          },
        },
      });
      message(answerText());
      result(0);
      return;
    case "modify-file": {
      await stdinDone;
      const name = process.env.FAKE_COPILOT_WRITE ?? "modified.txt";
      writeFileSync(name, "changed by the run\n");
      start();
      message(answerText());
      result(0, [name]);
      return;
    }
    case "not-signed-in":
      start();
      process.stderr.write("Error: No supported model available\n");
      result(1);
      process.exit(1);
      return;
    case "signed-out-midrun":
      start();
      message("working on it");
      process.stderr.write("Error: No supported model available\n");
      result(1);
      process.exit(1);
      return;
    case "unknown-model":
      start();
      emit({
        type: "session.error",
        timestamp: now(),
        data: {
          errorType: "query",
          message: `Execution failed: Model "${model}" is not available.`,
        },
      });
      result(1);
      process.exit(1);
      return;
    case "fail":
      start();
      process.stderr.write("boom: something broke\n");
      process.exit(2);
      return;
    case "hang":
      start();
      keepAlive();
      return;
    case "slow-drip":
      start();
      setInterval(() => process.stdout.write("x"), 200);
      return;
    case "huge-line": {
      start();
      const chunk = "y".repeat(1024 * 1024);
      const timer = setInterval(() => process.stdout.write(chunk), 5);
      process.on("SIGTERM", () => clearInterval(timer));
      return;
    }
    case "ignore-stdin-spawn-child": {
      const child = spawn(
        process.execPath,
        ["-e", "setInterval(() => {}, 1000)"],
        { stdio: "ignore" },
      );
      if (process.env.FAKE_COPILOT_PIDFILE)
        writeFileSync(process.env.FAKE_COPILOT_PIDFILE, String(child.pid));
      process.on("SIGTERM", () => {});
      start();
      keepAlive();
      return;
    }
    default:
      process.stderr.write(`unknown scenario ${scenario}\n`);
      process.exit(3);
  }
}

main();
