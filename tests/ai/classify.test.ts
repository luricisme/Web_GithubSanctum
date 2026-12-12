import { describe, expect, it } from "vitest";
import {
  MIN_COPILOT_VERSION,
  classifyEnd,
  compareVersions,
  isTooOld,
  parseEvent,
  summariseEvents,
  type RunEvent,
} from "@/lib/ai/classify";

const start = (model = "m", version = "1.0.125"): RunEvent => ({
  type: "session.start",
  data: { selectedModel: model, copilotVersion: version },
});
const result = (exitCode: number, files: string[] = []): RunEvent => ({
  type: "result",
  exitCode,
  usage: { codeChanges: { filesModified: files } },
});

describe("classifyEnd (probes P2 and P3)", () => {
  it("not signed in: stderr 'No supported model available' with no session.error", () => {
    const failure = classifyEnd({
      exitCode: 1,
      stderr: "Error: No supported model available",
      events: [start(), result(1)],
    });
    expect(failure?.reason).toBe("copilot_not_signed_in");
  });

  it("model unavailable: a session.error that names the model", () => {
    const failure = classifyEnd({
      exitCode: 1,
      stderr: "",
      events: [
        start("not-a-real-model"),
        {
          type: "session.error",
          data: {
            message:
              'Execution failed: Model "not-a-real-model" is not available.',
          },
        },
        result(1),
      ],
    });
    expect(failure?.reason).toBe("model_unavailable");
  });

  it("a session.error wins over the not-signed-in text", () => {
    const failure = classifyEnd({
      exitCode: 1,
      stderr: "Error: No supported model available",
      events: [
        {
          type: "session.error",
          data: { message: 'Model "x" is not available.' },
        },
      ],
    });
    expect(failure?.reason).toBe("model_unavailable");
  });

  it("not installed: the program could not start", () => {
    expect(
      classifyEnd({
        exitCode: null,
        stderr: "",
        events: [],
        spawnErrorCode: "ENOENT",
      })?.reason,
    ).toBe("copilot_not_installed");
  });

  it("any other non-zero exit is copilot_failed with a short redacted excerpt", () => {
    const failure = classifyEnd({
      exitCode: 2,
      stderr: `boom ghp_${"x".repeat(36)} ${"y".repeat(1000)}`,
      events: [],
    });
    expect(failure?.reason).toBe("copilot_failed");
    expect(failure?.detail).not.toMatch(/ghp_/);
    expect(failure!.detail!.length).toBeLessThan(450);
  });

  it("a clean exit is not a failure", () => {
    expect(
      classifyEnd({ exitCode: 0, stderr: "", events: [start(), result(0)] }),
    ).toBeNull();
  });
});

describe("summariseEvents", () => {
  it("reads the model, version, files modified and denied permission requests", () => {
    const summary = summariseEvents([
      start("gpt-x", "1.0.125"),
      {
        type: "tool.execution_start",
        data: {
          toolCallId: "c1",
          toolName: "view",
          arguments: { path: "C:\\Windows\\win.ini" },
        },
      },
      {
        type: "tool.execution_complete",
        timestamp: "t",
        data: {
          toolCallId: "c1",
          success: false,
          error: { code: "denied", message: "Permission denied" },
        },
      },
      {
        type: "tool.execution_start",
        data: {
          toolCallId: "c2",
          toolName: "bash",
          arguments: { command: "whoami" },
        },
      },
      {
        type: "tool.execution_complete",
        data: {
          toolCallId: "c2",
          success: false,
          result: { content: "Tool 'bash' does not exist." },
          error: { code: "failure", message: "Tool 'bash' does not exist." },
        },
      },
      result(0, ["a.txt"]),
    ]);
    expect(summary).toMatchObject({
      model: "gpt-x",
      cliVersion: "1.0.125",
      filesModified: ["a.txt"],
      resultExitCode: 0,
      // Only the call that ended with code "denied" counts: a tool that does not exist is not a denial.
      denied: [{ tool: "view", argument: "C:\\Windows\\win.ini", at: "t" }],
    });
  });

  it("a permission-denied event is not a failure by itself", () => {
    const events = [
      start(),
      {
        type: "tool.execution_start",
        data: { toolCallId: "c", toolName: "view", arguments: {} },
      },
      {
        type: "tool.execution_complete",
        data: { toolCallId: "c", success: false, error: { code: "denied" } },
      },
      result(0),
    ];
    expect(classifyEnd({ exitCode: 0, stderr: "", events })).toBeNull();
  });
});

describe("parseEvent and versions", () => {
  it("parses an event line and ignores anything else", () => {
    expect(parseEvent('{"type":"result","exitCode":0}')).toMatchObject({
      type: "result",
    });
    for (const bad of ["", "plain text", "{not json", "[1,2]", '{"no":"type"}'])
      expect(parseEvent(bad)).toBeNull();
  });

  it("compares versions and flags one older than the proven version", () => {
    expect(compareVersions("1.0.125", "1.0.121")).toBe(1);
    expect(compareVersions("1.0.9", "1.0.10")).toBe(-1);
    expect(compareVersions("1.0.121", "1.0.121")).toBe(0);
    expect(isTooOld("1.0.120")).toBe(true);
    expect(isTooOld(MIN_COPILOT_VERSION)).toBe(false);
    expect(isTooOld("2.0.0")).toBe(false);
  });
});
