import { expect, it } from "vitest";
import {
  addCommentInput,
  deleteCommentInput,
  editCommentInput,
  failure,
  messageFor,
  startReviewRunInput,
  submitReviewInput,
} from "@/lib/review/actions";
import { MAX_COMMENT, MAX_INSTRUCTION } from "@/lib/review/limits";

const oid = "b".repeat(40);

it("refuses unknown keys in every action input", () => {
  expect(
    addCommentInput.safeParse({
      ref: { owner: "a", repo: "b", number: 1 },
      nodeId: "N",
      headOid: oid,
      path: "a",
      side: "RIGHT",
      line: 1,
      body: "x",
      extra: 1,
    }).success,
  ).toBe(false);
  expect(
    deleteCommentInput.safeParse({ id: 1, expectedVersion: 1, owner: "x" })
      .success,
  ).toBe(false);
});

it("takes the head the user is looking at when adding a comment", () => {
  const base = {
    ref: { owner: "a", repo: "b", number: 1 },
    nodeId: "N",
    path: "a",
    side: "RIGHT",
    line: 1,
    body: "x",
  };
  expect(addCommentInput.safeParse(base).success).toBe(false);
  expect(addCommentInput.safeParse({ ...base, headOid: "short" }).success).toBe(
    false,
  );
  expect(addCommentInput.safeParse({ ...base, headOid: oid }).success).toBe(
    true,
  );
});

it("limits every string", () => {
  expect(
    editCommentInput.safeParse({
      id: 1,
      body: "x".repeat(MAX_COMMENT + 1),
      expectedVersion: 1,
    }).success,
  ).toBe(false);
  expect(
    startReviewRunInput.safeParse({
      ref: { owner: "a", repo: "b", number: 1 },
      nodeId: "N",
      mode: "review",
      model: "m",
      ruleSetIds: [],
      range: "whole",
      instruction: "x".repeat(MAX_INSTRUCTION + 1),
    }).success,
  ).toBe(false);
  expect(
    submitReviewInput.safeParse({
      nodeId: "N",
      headOid: oid,
      verdict: "SHRUG",
      summary: "",
      expectedVersion: 1,
    }).success,
  ).toBe(false);
});

it("answers with one plain sentence per code and never a raw error", () => {
  const result = failure("head_moved");
  expect(result.ok).toBe(false);
  expect(result.message).toBe(messageFor("head_moved"));
  expect(result.message).not.toMatch(/Error|stack|undefined/);
});

// Feature 011, FR-008: the browser never supplies issue keys; the strict input refuses them.
it("refuses issue keys sent with a run request", () => {
  const ok = {
    ref: { owner: "acme", repo: "web", number: 1 },
    nodeId: "PR_node_1",
    mode: "review",
    model: "m",
    ruleSetIds: [],
    range: "whole",
  };
  expect(startReviewRunInput.safeParse(ok).success).toBe(true);
  expect(
    startReviewRunInput.safeParse({ ...ok, keys: ["ABC-1"] }).success,
  ).toBe(false);
  expect(
    startReviewRunInput.safeParse({ ...ok, linkedKeys: ["ABC-1"] }).success,
  ).toBe(false);
});
