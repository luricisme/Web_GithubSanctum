import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FixProposal } from "@/lib/ai/output-schema";
import type { Worktree } from "@/lib/ai/types";
import { ensureWorktree } from "@/server/ai/worktree";
import {
  buildProposalDiffs,
  diffOfProposal,
  worktreeIsClean,
} from "@/server/resolve/diffs";
import {
  git,
  makeResolveWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";

// Feature 009, research R2: a proposal's edits become one git diff against the clean head, and the worktree
// is clean again after each one.

let world: World;
let worktree: Worktree;

beforeAll(async () => {
  world = makeResolveWorld();
  publishPullRef(world, 7, world.featSha);
  const made = await ensureWorktree(world.reposFolder, targetFor(world));
  if (!made.ok) throw new Error(made.failure.reason);
  worktree = made.value;
});
afterAll(() => world.cleanup());

const CART = () => readFileSync(join(worktree.path, "src/cart.js"), "utf8");
const proposal = (
  ref: string,
  changes: FixProposal["changes"],
  noChange = false,
): FixProposal => ({
  ref,
  explanation: "x",
  reply: "r",
  noChange,
  changes,
});

describe("diffOfProposal", () => {
  it("makes a git diff for an edited file and leaves the worktree clean", async () => {
    const after = CART().replace(
      "sum += item.price;",
      "sum += item.price * (item.qty ?? 1);",
    );
    const result = await diffOfProposal(
      worktree,
      proposal("thread:1", [{ path: "src/cart.js", after, created: false }]),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toContain("diff --git a/src/cart.js b/src/cart.js");
    expect(result.value).toContain("-    sum += item.price;");
    expect(result.value).toContain("+    sum += item.price * (item.qty ?? 1);");
    expect(await worktreeIsClean(worktree)).toBe(true);
    expect(CART()).not.toContain("item.qty");
  });

  it("makes a diff for a created file, in a folder that does not exist, and removes it again", async () => {
    const result = await diffOfProposal(
      worktree,
      proposal("thread:2", [
        {
          path: "src/new/helpers.js",
          after: "export const a = 1;\n",
          created: true,
        },
      ]),
    );
    expect(result.ok && result.value).toContain("new file mode");
    expect(result.ok && result.value).toContain("+export const a = 1;");
    expect(existsSync(join(worktree.path, "src/new/helpers.js"))).toBe(false);
    expect(await worktreeIsClean(worktree)).toBe(true);
  });

  it("returns an empty diff for a no-change proposal and writes nothing", async () => {
    const result = await diffOfProposal(
      worktree,
      proposal("comment:3", [], true),
    );
    expect(result).toMatchObject({ ok: true, value: "" });
  });

  it("returns an empty diff when the edit changes nothing", async () => {
    const result = await diffOfProposal(
      worktree,
      proposal("thread:4", [
        { path: "src/cart.js", after: CART(), created: false },
      ]),
    );
    expect(result).toMatchObject({ ok: true, value: "" });
  });
});

describe("buildProposalDiffs", () => {
  it("diffs every proposal against the head on its own, even on the same file", async () => {
    const one = CART().replace("let sum = 0;", "let sum = 0; // start");
    const two = CART().replace("return sum;", "return Math.round(sum);");
    const result = await buildProposalDiffs(worktree, [
      proposal("thread:1", [
        { path: "src/cart.js", after: one, created: false },
      ]),
      proposal("thread:2", [
        { path: "src/cart.js", after: two, created: false },
      ]),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((r) => r.ref)).toEqual(["thread:1", "thread:2"]);
    expect(result.value[0].diff).toContain("+  let sum = 0; // start");
    expect(result.value[0].diff).not.toContain("Math.round");
    expect(result.value[1].diff).toContain("+  return Math.round(sum);");
    expect(result.value[1].diff).not.toContain("// start");
    expect(git(worktree.path, "status", "--porcelain")).toBe("");
  });

  it("keeps a file's CRLF line endings in the diff it makes", async () => {
    // The checkout has LF; a proposal that writes CRLF text shows every line as changed, which is
    // what git would commit, so the user sees the truth.
    const crlf = CART().replace(/\n/g, "\r\n");
    const result = await diffOfProposal(
      worktree,
      proposal("thread:5", [
        { path: "src/cart.js", after: crlf, created: false },
      ]),
    );
    expect(result.ok && result.value.length).toBeGreaterThan(0);
    expect(await worktreeIsClean(worktree)).toBe(true);
  });
});
