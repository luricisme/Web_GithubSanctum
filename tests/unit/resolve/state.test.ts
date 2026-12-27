import { describe, expect, it } from "vitest";
import {
  PROPOSAL_STATES,
  canApply,
  canCommit,
  canReply,
  canRun,
  canTransition,
  canUserSet,
  isLive,
} from "@/lib/resolve/state";

describe("proposal state machine", () => {
  it("lets me approve, reject and undo a fresh proposal", () => {
    expect(canUserSet("proposed", "approved")).toBe(true);
    expect(canUserSet("proposed", "rejected")).toBe(true);
    expect(canUserSet("approved", "proposed")).toBe(true);
    expect(canUserSet("rejected", "proposed")).toBe(true);
    expect(canUserSet("proposed", "proposed")).toBe(false);
  });

  it("never lets me set a state on an applied, pushed, replaced or stale proposal", () => {
    for (const state of [
      "applied",
      "pushed",
      "superseded",
      "out_of_date",
    ] as const)
      for (const to of ["proposed", "approved", "rejected"] as const)
        expect(canUserSet(state, to)).toBe(false);
  });

  it("applies only from approved and moves back only from applied", () => {
    expect(canTransition("approved", "applied")).toBe(true);
    expect(canTransition("approved", "apply_failed")).toBe(true);
    expect(canTransition("proposed", "applied")).toBe(false);
    expect(canTransition("rejected", "applied")).toBe(false);
    expect(canTransition("applied", "approved")).toBe(true);
    expect(canTransition("applied", "pushed")).toBe(true);
    expect(canTransition("approved", "pushed")).toBe(false);
  });

  it("makes a pushed or replaced proposal final and lets a stale one only be replaced", () => {
    for (const to of PROPOSAL_STATES) {
      expect(canTransition("pushed", to)).toBe(to === "superseded");
      expect(canTransition("superseded", to)).toBe(false);
    }
    expect(canTransition("out_of_date", "superseded")).toBe(true);
    expect(canTransition("out_of_date", "approved")).toBe(false);
  });

  it("lets a proposal that did not apply be approved again after an edit", () => {
    expect(canTransition("apply_failed", "approved")).toBe(true);
    expect(canTransition("apply_failed", "applied")).toBe(false);
  });

  it("counts every state except superseded as live", () => {
    for (const state of PROPOSAL_STATES)
      expect(isLive(state)).toBe(state !== "superseded");
  });
});

describe("what the flow may do", () => {
  it("runs only on a worktree without changes of mine", () => {
    expect(canRun("none").ok).toBe(true);
    expect(canRun("clean").ok).toBe(true);
    expect(canRun("changed")).toEqual({
      ok: false,
      reason: "worktree_changed",
    });
  });

  it("applies when an approved proposal carries a change", () => {
    expect(canApply([{ state: "approved", noChange: false }])).toBe(true);
    expect(canApply([{ state: "approved", noChange: true }])).toBe(false);
    expect(canApply([{ state: "proposed", noChange: false }])).toBe(false);
  });

  it("commits an applied change or a hand change, never a no-change answer alone", () => {
    expect(canCommit([{ state: "applied", noChange: false }], false)).toBe(
      true,
    );
    expect(canCommit([], true)).toBe(true);
    expect(canCommit([{ state: "approved", noChange: true }], false)).toBe(
      false,
    );
  });

  it("replies after the push for a change and without one for a no-change answer", () => {
    expect(canReply({ state: "pushed", noChange: false })).toBe(true);
    expect(canReply({ state: "applied", noChange: false })).toBe(false);
    expect(canReply({ state: "approved", noChange: true })).toBe(true);
    expect(canReply({ state: "proposed", noChange: true })).toBe(false);
  });
});
