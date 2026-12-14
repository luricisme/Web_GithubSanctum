import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parseDiffAnchors } from "@/lib/ai/anchor";
import {
  classifyEnd,
  parseEvent,
  summariseEvents,
  type RunEvent,
} from "@/lib/ai/classify";
import { parseRunOutput } from "@/lib/ai/output-schema";
import { redactText } from "@/lib/ai/redact";
import { extractAnswer, validateAnswer } from "@/server/ai/answer";

const message = (content: unknown, toolRequests?: unknown): RunEvent => ({
  type: "assistant.message",
  data: { content, toolRequests },
});

describe("extractAnswer (live proof L1)", () => {
  it("takes the last assistant message that has content and ignores earlier ones", () => {
    const events = [
      message("", [{ name: "glob" }]),
      message("first thought"),
      message("", [{ name: "view" }]),
      message('{"findings":[]}'),
    ];
    expect(extractAnswer(events)).toBe('{"findings":[]}');
  });

  it("skips empty, blank and non-text content, and other event types", () => {
    const events: RunEvent[] = [
      message("real answer"),
      message(""),
      message("   \n"),
      message(42),
      message(undefined),
      { type: "assistant.message_delta", data: { deltaContent: "ignored" } },
      { type: "result", exitCode: 0 },
    ];
    expect(extractAnswer(events)).toBe("real answer");
  });

  it("returns null when there is no assistant message with content", () => {
    expect(extractAnswer([])).toBeNull();
    expect(
      extractAnswer([message(""), { type: "result", exitCode: 0 }]),
    ).toBeNull();
  });
});

describe("the recorded real events of a Copilot CLI 1.0.125 session", () => {
  const raw = readFileSync(
    "tests/support/fixtures/copilot-real-events.jsonl",
    "utf8",
  );
  const runs = new Map<string, RunEvent[]>();
  let current = "";
  for (const line of raw.split("\n")) {
    if (line.trim() === "") continue;
    const meta = JSON.parse(line) as { _run?: string };
    if (meta._run) {
      current = meta._run;
      runs.set(current, []);
    } else {
      const event = parseEvent(line);
      if (event) runs.get(current)!.push(event);
    }
  }

  it("holds the three recorded runs", () => {
    expect([...runs.keys()]).toEqual(["answer", "denied", "unknown-model"]);
    expect(runs.get("answer")!.some((e) => e.type === "session.start")).toBe(
      true,
    );
  });

  it("the answer run: the final message is one JSON object that passes the schema (no fence, no prose)", () => {
    const events = runs.get("answer")!;
    const text = extractAnswer(events)!;
    expect(text.startsWith("{")).toBe(true);
    const parsed = parseRunOutput("review", text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.findings).toHaveLength(1);
      expect(parsed.value.findings[0].path).toBe("src\\cart.js"); // a Windows separator, normalised later
    }
    const summary = summariseEvents(events);
    expect(summary).toMatchObject({
      model: "claude-sonnet-5.5",
      cliVersion: "1.0.125",
      resultExitCode: 0,
      denied: [],
    });
    expect(classifyEnd({ exitCode: 0, stderr: "", events })).toBeNull();
  });

  it("the denied run: the outside read is a denial, 'does not exist' is not, and the model reports all three", () => {
    const events = runs.get("denied")!;
    const summary = summariseEvents(events);
    expect(summary.denied).toEqual([
      expect.objectContaining({
        tool: "view",
        argument: expect.stringContaining("win.ini"),
      }),
    ]);
    expect(extractAnswer(events)).toBe(
      '{"outsideRead":"denied","write":"denied","shell":"denied"}',
    );
    expect(classifyEnd({ exitCode: 0, stderr: "", events })).toBeNull();
  });

  it("the unknown-model run is classified model_unavailable", () => {
    const events = runs.get("unknown-model")!;
    expect(classifyEnd({ exitCode: 1, stderr: "", events })?.reason).toBe(
      "model_unavailable",
    );
  });

  it("holds no token, no real home path and no account name (SC-008)", () => {
    expect(redactText(raw, raw.length + 10)).toBe(raw);
    expect(raw).not.toMatch(/luongtrinh|Luong|C:\\\\?Users\\\\?(?!USER)/);
    expect(raw).not.toMatch(/gh[pousr]_|github_pat_|Bearer /);
  });
});

describe("the real finding against the real diff of pull request #2", () => {
  // The model reviewed the whole repository and chose line 6 of src/cart.js; the PR changed lines 9 to 15.
  const DIFF = [
    "diff --git a/src/cart.js b/src/cart.js",
    "--- a/src/cart.js",
    "+++ b/src/cart.js",
    "@@ -9,7 +9,7 @@ export function addItem(cart, name, price, quantity = 1) {",
    " ",
    " export function total(cart) {",
    "   let sum = 0;",
    "-  for (let i = 0; i < cart.items.length - 1; i++) {",
    "+  for (let i = 0; i < cart.items.length; i++) {",
    "     sum += cart.items[i].price * cart.items[i].quantity;",
    "   }",
    "   return sum;",
    "",
  ].join("\n");
  const anchors = parseDiffAnchors(DIFF);
  const dir = mkdtempSync(join(tmpdir(), "answer-"));
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "cart.js"), "x\n".repeat(30));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const finding = (line: number) =>
    JSON.stringify({
      findings: [
        {
          path: "src\\cart.js",
          line,
          side: "RIGHT",
          severity: "minor",
          rule: null,
          explanation: "x",
          comment: "y",
        },
      ],
    });

  it("drops a finding that is not in the diff and keeps going (the model commented on code the PR did not touch)", async () => {
    const result = await validateAnswer("review", finding(6), {
      worktree: { path: dir },
      anchors,
      filesChanged: [],
    });
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.findings).toEqual([]);
    expect(result.ok && result.value.dropped).toEqual([
      {
        path: "src/cart.js",
        line: 6,
        side: "RIGHT",
        reason: "line_not_in_diff",
      },
    ]);
  });

  it("is accepted on a line the PR changed, with the Windows separator normalised", async () => {
    const result = await validateAnswer("review", finding(12), {
      worktree: { path: dir },
      anchors,
      filesChanged: [],
    });
    expect(result.ok && result.value.findings[0].path).toBe("src/cart.js");
  });
});
