import { describe, expect, it } from "vitest";
import { plain } from "@/server/issues/plain";

describe("plain: wiki markup", () => {
  it("reduces headings, bullets, code, links, mentions, tables and macros", () => {
    const text = plain(
      [
        "h2. Steps",
        "* first *bold* and _italic_",
        "## second",
        "{code:java}int x = 1;{code}",
        "See [the page|https://example.invalid/p] and [https://example.invalid/q].",
        "Ask [~accountid:abc123] about {color:red}this{color}.",
        "||Name||Value||",
        "|a|b|",
        "!shot.png!",
      ].join("\n"),
    );
    expect(text).toBe(
      [
        "Steps",
        "- first bold and italic",
        "- second",
        "int x = 1;",
        "See the page (https://example.invalid/p) and https://example.invalid/q.",
        "Ask @user about this.",
        "Name | Value",
        "a | b",
        "(image shot.png)",
      ].join("\n"),
    );
  });
  it("removes control characters and keeps lines", () => {
    expect(plain("a\u0000b\u001b[31m\r\nc")).toBe("ab[31m\nc");
  });
  it("gives an empty string for null and undefined", () => {
    expect(plain(null)).toBe("");
    expect(plain(undefined)).toBe("");
  });
});

describe("plain: ADF", () => {
  it("walks paragraphs, breaks, lists, code, mentions and cards", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hello" },
            { type: "hardBreak" },
            { type: "text", text: "world" },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "one" }] },
              ],
            },
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "two" }] },
              ],
            },
          ],
        },
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "first" }],
                },
              ],
            },
          ],
        },
        { type: "codeBlock", content: [{ type: "text", text: "x = 1" }] },
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { text: "@Ann" } },
            { type: "text", text: " see " },
            { type: "inlineCard", attrs: { url: "https://example.invalid/x" } },
          ],
        },
      ],
    };
    expect(plain(doc)).toBe(
      [
        "Hello",
        "world",
        "- one",
        "- two",
        "1. first",
        "x = 1",
        "@Ann see https://example.invalid/x",
      ].join("\n"),
    );
  });
});
