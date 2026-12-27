// The life of a proposal (specs/009-resolve-comments-flow/data-model.md, "State transitions"). Pure.

export const PROPOSAL_STATES = [
  "proposed",
  "approved",
  "rejected",
  "applied",
  "apply_failed",
  "pushed",
  "superseded",
  "out_of_date",
] as const;
export type ProposalState = (typeof PROPOSAL_STATES)[number];

/** What I can set by hand with approve, reject and undo. */
export type UserState = "proposed" | "approved" | "rejected";

const USER: Record<ProposalState, UserState[]> = {
  proposed: ["approved", "rejected"],
  approved: ["proposed", "rejected"],
  rejected: ["proposed", "approved"],
  // A proposal that did not apply can be edited and approved again, or dropped.
  apply_failed: ["proposed", "rejected", "approved"],
  applied: [],
  pushed: [],
  superseded: [],
  out_of_date: [],
};

export const canUserSet = (from: ProposalState, to: UserState) =>
  USER[from].includes(to);

/** Moves the apply step and the push make; never a button of the proposal box. */
const SYSTEM: Record<ProposalState, ProposalState[]> = {
  proposed: ["out_of_date", "superseded"],
  approved: ["applied", "apply_failed", "out_of_date", "superseded"],
  rejected: ["out_of_date", "superseded"],
  applied: ["approved", "pushed", "out_of_date"],
  apply_failed: ["out_of_date", "superseded"],
  // A new run for the same target closes an earlier, already pushed proposal.
  pushed: ["superseded"],
  superseded: [],
  out_of_date: ["superseded"],
};

export const canTransition = (from: ProposalState, to: ProposalState) =>
  from === to
    ? false
    : canUserSet(from, to as UserState) || SYSTEM[from].includes(to);

/** A proposal that is part of the PR's current work: everything except one that was replaced. */
export const isLive = (state: ProposalState) => state !== "superseded";

/** States in which a proposal has a say in the apply step. */
export const isApplicable = (state: ProposalState) =>
  state === "approved" || state === "applied";

export type WorktreeState = "none" | "clean" | "changed";

/** A run (or a regenerate) needs a clean worktree (spec clarification 1, FR-008). */
export function canRun(worktree: WorktreeState): {
  ok: boolean;
  reason?: "worktree_changed";
} {
  return worktree === "changed"
    ? { ok: false, reason: "worktree_changed" }
    : { ok: true };
}

export type ProposalLike = { state: ProposalState; noChange: boolean };

/** The apply step has something to apply when an approved proposal carries a change. */
export const canApply = (proposals: ProposalLike[]) =>
  proposals.some((p) => p.state === "approved" && !p.noChange);

/** Commit and push needs a change in the worktree: an applied proposal or a change of mine. */
export const canCommit = (proposals: ProposalLike[], handChanges: boolean) =>
  proposals.some((p) => p.state === "applied" && !p.noChange) || handChanges;

/** Replies go out for proposals I approved (changes after their push, no-change at any time). */
export const canReply = (p: ProposalLike) =>
  (p.state === "pushed" && !p.noChange) ||
  (p.state === "approved" && p.noChange);
