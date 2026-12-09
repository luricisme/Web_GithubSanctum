import { expect, it } from "vitest";
import * as github from "@/server/github";

it("exposes only the transport, no GitHub operations (Story 3, scenario 4)", () => {
  expect(Object.keys(github).sort()).toEqual([
    "GITHUB_API_BASE_URL",
    "githubFetch",
  ]);
});
