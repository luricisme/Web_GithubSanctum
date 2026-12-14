import { expect, it } from "vitest";
import { AI_FAILURE_REASONS } from "@/lib/ai/failures";
import { failureView } from "@/lib/review/run-status";

it("has a sentence and a next step for the three review reasons and the ended PR", () => {
  for (const reason of [
    "nothing_usable",
    "interrupted",
    "preflight",
    "pr_ended",
  ]) {
    const view = failureView(reason);
    expect(view.reason).toBe(reason);
    expect(view.message.length).toBeGreaterThan(10);
    expect(view.next.length).toBeGreaterThan(10);
  }
});

it("has a sentence and a next step for every closed reason of 005", () => {
  for (const reason of AI_FAILURE_REASONS) {
    const view = failureView(reason, `005 says: ${reason}`);
    expect(view.reason).toBe(reason);
    expect(view.message).toContain(reason);
    expect(view.next).not.toBe("");
  }
});

it("never lets an unknown reason through as itself and never invents a message from it", () => {
  const view = failureView("C:\\secret\\path leaked");
  expect(view.reason).toBe("internal");
  expect(JSON.stringify(view)).not.toMatch(/secret|leaked/);
});

it("points the common reasons at the Setup section that fixes them", () => {
  expect(failureView("model_unavailable").next).toMatch(/Models/);
  expect(failureView("repos_folder_unset").next).toMatch(/Repositories/);
  expect(failureView("copilot_not_installed").next).toMatch(/Connections/);
});
