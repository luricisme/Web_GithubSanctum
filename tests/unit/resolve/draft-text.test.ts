import { describe, expect, it } from "vitest";
import {
  draftChangeReply,
  draftCommitMessage,
  draftNoChangeReply,
  firstSentence,
  quoteForGeneralReply,
  type HandledItem,
} from "@/lib/resolve/draft-text";

const item = (over: Partial<HandledItem> = {}): HandledItem => ({
  targetKind: "thread",
  path: "src/cart.js",
  line: 12,
  explanation: "Renamed the variable. Also moved it.",
  noChange: false,
  ...over,
});

describe("draftCommitMessage", () => {
  it("lists each change with its place and the first sentence", () => {
    const m = draftCommitMessage([
      item(),
      item({ path: "src/util.js", line: null, explanation: "Added a guard" }),
    ]);
    expect(m.subject).toBe("Address review comments");
    expect(m.text).toBe(
      "Address review comments\n\n- src/cart.js:12: Renamed the variable.\n- src/util.js: Added a guard",
    );
  });

  it("names general comments by their author and skips no-change answers", () => {
    const m = draftCommitMessage([
      item({
        targetKind: "general",
        path: null,
        line: null,
        author: "reviewer-a",
      }),
      item({ noChange: true, explanation: "Fine as is." }),
    ]);
    expect(m.body).toBe("- comment by @reviewer-a: Renamed the variable.");
  });

  it("changes the subject for findings only and for a mix", () => {
    expect(draftCommitMessage([item({ targetKind: "finding" })]).subject).toBe(
      "Fix issues found in self-review",
    );
    expect(
      draftCommitMessage([item(), item({ targetKind: "finding" })]).subject,
    ).toBe("Address review comments and self-review findings");
  });

  it("never adds a trailer, signature or tool mention", () => {
    const m = draftCommitMessage([item()]).text;
    expect(m).not.toMatch(
      /co-authored|signed-off|generated|claude|copilot|\bai\b/i,
    );
  });

  it("cuts a long sentence and strips control characters", () => {
    expect(firstSentence("x".repeat(300)).length).toBeLessThanOrEqual(110);
    expect(firstSentence("a\u0007b")).toBe("ab");
  });
});

describe("replies", () => {
  it("links the commit after what was changed", () => {
    expect(
      draftChangeReply("Renamed it.", {
        sha: "abcdef1234567",
        url: "https://github.com/example-org/sample-repo/commit/abcdef1234567",
      }),
    ).toBe(
      "Renamed it.\n\nFixed in abcdef1: https://github.com/example-org/sample-repo/commit/abcdef1234567",
    );
    expect(draftChangeReply("", { sha: "abcdef1234567", url: null })).toBe(
      "Fixed in abcdef1.",
    );
  });

  it("uses the explanation as it is for a no-change answer", () => {
    expect(draftNoChangeReply("  This is intended.\u0007 ")).toBe(
      "This is intended.",
    );
  });

  it("quotes the original, mentions its author and keeps my reply", () => {
    expect(
      quoteForGeneralReply("Please rename.\nAnd test.", "reviewer-a", "Done."),
    ).toBe("> Please rename.\n> And test.\n\n@reviewer-a Done.");
  });

  it("cuts a long quote and drops a mention that is not a login", () => {
    const text = quoteForGeneralReply("y".repeat(400), "bad name!", "ok");
    expect(text.startsWith("> " + "y".repeat(300) + "…")).toBe(true);
    expect(text.endsWith("\n\nok")).toBe(true);
    expect(text).not.toContain("@");
  });
});
