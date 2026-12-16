import { expect, it } from "vitest";
import * as issues from "@/server/issues";

it("exposes the checks and the loader of the Jira module, nothing else (contracts/jira-module.md)", () => {
  expect(Object.keys(issues).sort()).toEqual([
    "checkJira",
    "fetchLinkedIssues",
  ]);
});
