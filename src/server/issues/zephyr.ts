import type { LoadedIssue } from "@/lib/issues/schema";

// Zephyr Squad test steps (specs/011-linked-issues/research.md R3). NOT YET CONFIRMED: the exact paths, the
// headers and the canonical-request rule for the JWT `qsh` come from the user's `fetch-testcase.mjs`
// (task T034), which is not in this repository. Until that file is read, asking for steps fails with a
// clear error, the issue is kept without steps and the run shows the "Zephyr test steps could not be
// loaded" notice (spec FR-002: Zephyr only ever adds test steps).

export class ZephyrError extends Error {
  constructor(readonly code: "paths_not_confirmed" | "unavailable") {
    super(code);
    this.name = "ZephyrError";
  }
}

export async function getTestSteps(
  issue: Pick<LoadedIssue, "key">,
): Promise<NonNullable<LoadedIssue["steps"]>> {
  void issue;
  throw new ZephyrError("paths_not_confirmed");
}
