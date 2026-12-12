import { describe, expect, it } from "vitest";
import { excerpt, shortOid, stripControl, visibleEscapes } from "@/lib/pr/text";

describe("stripControl", () => {
  it("removes control characters but keeps newline and tab", () => {
    expect(stripControl("a\u0000b\u0007c\u001Bd\u007Fe\u0085f")).toBe("abcdef");
    expect(stripControl("line1\n\tline2")).toBe("line1\n\tline2");
  });

  it("removes a carriage return so lines end with a newline only", () => {
    expect(stripControl("a\r\nb")).toBe("a\nb");
  });
});

describe("visibleEscapes", () => {
  it("shows bidirectional overrides and zero-width characters", () => {
    expect(visibleEscapes("src/\u202Egnp.exe")).toBe("src/\\u{202E}gnp.exe");
    expect(visibleEscapes("ad\u200Bmin")).toBe("ad\\u{200B}min");
    expect(visibleEscapes("\uFEFFname")).toBe("\\u{FEFF}name");
  });

  it("leaves ordinary text, including other scripts, alone", () => {
    expect(visibleEscapes("src/héllo/日本語.ts")).toBe("src/héllo/日本語.ts");
  });
});

describe("excerpt", () => {
  it("takes the first non-empty line and removes Markdown markers", () => {
    expect(excerpt("\n\n## **Fix** the `thing` [now](http://x)\nmore")).toBe(
      "Fix the thing now",
    );
    expect(excerpt("> quoted ![alt](http://img)")).toBe("quoted alt");
    expect(excerpt("- item one")).toBe("item one");
  });

  it("cuts long text with an ellipsis without splitting a surrogate pair", () => {
    const text = "😀".repeat(200);
    const cut = excerpt(text, 120);
    expect(Array.from(cut)).toHaveLength(120);
    expect(cut.endsWith("…")).toBe(true);
    expect(excerpt("short", 120)).toBe("short");
  });

  it("returns an empty string for empty or control-only text", () => {
    expect(excerpt("")).toBe("");
    expect(excerpt("\u0000\u0001")).toBe("");
  });
});

describe("shortOid", () => {
  it("returns seven characters", () => {
    expect(shortOid("0123456789abcdef")).toBe("0123456");
    expect(shortOid("abc")).toBe("abc");
  });
});
