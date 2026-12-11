import { describe, expect, it } from "vitest";
import { parsePrAddress, prHref } from "@/lib/pr/address";

const ok = { owner: "lumen-works", repo: "billing-api", number: "482" };

describe("parsePrAddress", () => {
  it("accepts a normal address", () => {
    expect(parsePrAddress(ok)).toEqual({
      owner: "lumen-works",
      repo: "billing-api",
      number: 482,
    });
    expect(parsePrAddress({ ...ok, repo: "my.repo_name-2" })).not.toBeNull();
    expect(parsePrAddress({ ...ok, number: "2147483647" })).not.toBeNull();
  });

  it.each([
    ["an empty owner", { ...ok, owner: "" }],
    ["an owner starting with a dash", { ...ok, owner: "-x" }],
    ["an owner with a dot", { ...ok, owner: "a.b" }],
    ["an owner over 39 characters", { ...ok, owner: "a".repeat(40) }],
    ["an encoded slash in the repository", { ...ok, repo: "a%2Fb" }],
    ["a path traversal repository", { ...ok, repo: ".." }],
    ["a single dot repository", { ...ok, repo: "." }],
    ["a repository over 100 characters", { ...ok, repo: "r".repeat(101) }],
    ["a unicode look-alike owner", { ...ok, owner: "lumen-w\u043Erks" }],
    ["a zero number", { ...ok, number: "0" }],
    ["a leading zero", { ...ok, number: "007" }],
    ["a signed number", { ...ok, number: "+5" }],
    ["a decimal number", { ...ok, number: "1.5" }],
    ["an exponent number", { ...ok, number: "1e3" }],
    ["a number over the integer limit", { ...ok, number: "2147483648" }],
    ["a number with spaces", { ...ok, number: " 5" }],
    ["a very long number", { ...ok, number: "9".repeat(30) }],
  ])("rejects %s", (_label, input) => {
    expect(parsePrAddress(input)).toBeNull();
  });
});

describe("prHref", () => {
  it("builds the address and carries an encoded back query", () => {
    expect(prHref("o", "r", 5)).toBe("/pr/o/r/5");
    expect(prHref("o", "r", 5, "tab=review&q=a b")).toBe(
      "/pr/o/r/5?back=tab%3Dreview%26q%3Da%20b",
    );
  });

  it("encodes path segments", () => {
    expect(prHref("a b", "c/d", 1)).toBe("/pr/a%20b/c%2Fd/1");
  });
});
