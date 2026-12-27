import { describe, expect, it } from "vitest";
import { applyEdits } from "@/lib/resolve/edits";

describe("applyEdits", () => {
  it("replaces text that occurs exactly once", () => {
    const r = applyEdits("a\nb\nc\n", [{ find: "b", replace: "B" }]);
    expect(r).toEqual({ ok: true, text: "a\nB\nc\n" });
  });

  it("fails when the text is missing or empty", () => {
    expect(applyEdits("abc", [{ find: "x", replace: "y" }])).toEqual({
      ok: false,
      reason: "find_not_found",
    });
    expect(applyEdits("abc", [{ find: "", replace: "y" }])).toEqual({
      ok: false,
      reason: "find_not_found",
    });
  });

  it("fails when the text occurs twice", () => {
    expect(applyEdits("aa", [{ find: "a", replace: "b" }])).toEqual({
      ok: false,
      reason: "find_ambiguous",
    });
  });

  it("refuses overlapping edits", () => {
    expect(
      applyEdits("abcdef", [
        { find: "abcd", replace: "1" },
        { find: "cdef", replace: "2" },
      ]),
    ).toEqual({ ok: false, reason: "edit_overlap" });
  });

  it("applies several separate edits whatever their order", () => {
    const r = applyEdits("one two three", [
      { find: "three", replace: "3" },
      { find: "one", replace: "1" },
    ]);
    expect(r).toEqual({ ok: true, text: "1 two 3" });
  });

  it("keeps the file's CRLF line endings and accepts LF in find", () => {
    const r = applyEdits("a\r\nb\r\nc\r\n", [
      { find: "a\nb", replace: "x\ny\nz" },
    ]);
    expect(r).toEqual({ ok: true, text: "x\r\ny\r\nz\r\nc\r\n" });
  });

  it("allows an empty replacement (deleting text)", () => {
    expect(applyEdits("keep drop", [{ find: " drop", replace: "" }])).toEqual({
      ok: true,
      text: "keep",
    });
  });
});
