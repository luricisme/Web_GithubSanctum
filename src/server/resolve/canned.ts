import { fail } from "@/lib/ai/failures";
import type { FixAnswer, FixProposal } from "@/lib/ai/output-schema";
import type { AiRunResult, Worktree } from "@/lib/ai/types";
import type { RunHandle, StartRunInput } from "@/server/ai/copilot-run";
import type { ResolveDeps } from "./run";

// The resolve run of the FIXTURE STACK (end-to-end tests, Lighthouse, the Hallmark gate): GitHub is the local
// fixture server and Copilot is this canned answer, so no git, no clone and no AI run happens (the same idea as
// ../review/canned.ts). Selected only when SANCTUM_FIXTURE_TOOLS is set, which a real install never sets.
// The answer is built from the targets of the prompt: the first target gets a change, the second a "no change
// needed" answer, the third a change again, and so on; a target whose ref contains `FAIL` gets none, so the
// per-target failure can be seen.

const STEP_MS = Number(process.env.SANCTUM_FIXTURE_RESOLVE_MS ?? 700);

type Seen = { ref: string; path: string | null };

function targetsOf(prompt: string): Seen[] {
  const out: Seen[] = [];
  const blocks = prompt.split(/^### Target \d+: /m).slice(1);
  for (const block of blocks) {
    const ref = block.split(/\r?\n/, 1)[0].trim();
    const file = /^file: (.+?)(?::\d+)?(?: \(outdated.*\))?$/m.exec(block)?.[1];
    out.push({
      ref,
      path: file && !file.startsWith("none") ? file : null,
    });
  }
  return out;
}

export const cannedDiff = (path: string) =>
  `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1,2 +1,3 @@\n context line\n+// canned fix for the fixture stack\n context end\n`;

function answerFor(prompt: string): FixAnswer {
  const proposals: FixProposal[] = [];
  const failed: FixAnswer["failed"] = [];
  targetsOf(prompt).forEach((target, index) => {
    if (target.ref.includes("FAIL")) {
      failed.push({ ref: target.ref, reason: "find_not_found" });
      return;
    }
    const change = index % 2 === 0;
    proposals.push({
      ref: target.ref,
      explanation: change
        ? "A canned proposal for the fixture stack: it adds one line near the commented code."
        : "A canned answer for the fixture stack: the code is fine as it is.",
      reply: change
        ? "Added the line you asked for."
        : "This is intended, so I left it as it is.",
      noChange: !change,
      changes: change
        ? [
            {
              path: target.path ?? "src/fixture.ts",
              after: "canned",
              created: false,
            },
          ]
        : [],
    });
  });
  return { proposals, failed };
}

export function cannedResolveDeps(base: ResolveDeps): ResolveDeps {
  return {
    ...base,
    async ensureWorktree(_folder, target) {
      const worktree: Worktree = {
        path: "/fixture/worktree",
        clonePath: "/fixture/clone",
        target,
        headOid: target.headOid,
        outcome: "reused",
      };
      return { ok: true, value: worktree };
    },
    isDirty: async () => false,
    async buildDiffs(_worktree, proposals) {
      return {
        ok: true,
        value: proposals.map((p) => ({
          ref: p.ref,
          diff: p.noChange
            ? ""
            : cannedDiff(p.changes[0]?.path ?? "src/fixture.ts"),
        })),
      };
    },
    startRun(input: StartRunInput): RunHandle {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let finish: (result: AiRunResult) => void = () => undefined;
      const meta = {
        kind: "fix" as const,
        headOid: input.worktree.headOid,
        model: input.model,
        cliVersion: "fixture",
        cliPath: "fixture",
        startedAt: new Date().toISOString(),
        durationMs: STEP_MS,
        filesChanged: [],
        denied: [],
        worktreePath: input.worktree.path,
      };
      const done = new Promise<AiRunResult>((resolve) => {
        finish = resolve;
        timer = setTimeout(
          () => resolve({ ok: true, output: answerFor(input.prompt), meta }),
          STEP_MS,
        );
      });
      return {
        done,
        async cancel() {
          if (timer) clearTimeout(timer);
          finish({ ok: false, failure: fail("cancelled"), meta });
          await done;
        },
      };
    },
  };
}
