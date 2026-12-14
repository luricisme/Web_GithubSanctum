import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scanSource } from "../../scripts/check-hairline.mjs";

const dir = join(__dirname, "fixtures", "hairline");
const read = (name: string) => readFileSync(join(dir, name), "utf8");

const WRAPPER = "src/components/illustrations/HairlineFigure.tsx";
const INBOX_STATE = "src/components/sections/inbox/InboxState.tsx";
const RULE_SETS_LIST = "src/components/sections/setup/rules/RuleSetList.tsx";
const OTHER = "src/components/sections/inbox/PrRow.tsx";

describe("check-hairline scanner", () => {
  it("fails when a file other than the wrapper imports the figure or engine", () => {
    const failures = scanSource(read("imports-engine.tsx.fixture"), OTHER);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatchObject({ file: OTHER, line: 1 });
    expect(failures[1]).toMatchObject({ file: OTHER, line: 2 });
  });

  it("fails when the wrapper is used outside the empty-state components", () => {
    const failures = scanSource(read("uses-wrapper.tsx.fixture"), OTHER);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ file: OTHER, line: 1 });
  });

  it("passes the allowed layout", () => {
    expect(scanSource(read("wrapper.tsx.fixture"), WRAPPER)).toEqual([]);
    expect(scanSource(read("uses-wrapper.tsx.fixture"), INBOX_STATE)).toEqual(
      [],
    );
    expect(
      scanSource(read("uses-wrapper.tsx.fixture"), RULE_SETS_LIST),
    ).toEqual([]);
    expect(
      scanSource(`import { Badge } from "@/components/ui/badge";`, OTHER),
    ).toEqual([]);
  });
});
