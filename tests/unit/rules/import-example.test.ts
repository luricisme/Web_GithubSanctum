import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRuleSetFile } from "@/lib/rules/markdown";

// The example shown under "File format" on the import form must be a file the parser accepts.
describe("import form example", () => {
  it("parses", () => {
    const src = readFileSync(
      "src/components/sections/setup/rules/ImportForm.tsx",
      "utf8",
    );
    const body = /const EXAMPLE = `([\s\S]*?)`;/
      .exec(src)![1]
      .replaceAll("\\`", "`");
    const result = parseRuleSetFile(body.replaceAll("\r\n", "\n"));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rules).toHaveLength(2);
  });
});
