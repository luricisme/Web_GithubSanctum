import { fail } from "@/lib/ai/failures";
import type { AiRunResult, Worktree } from "@/lib/ai/types";
import type { ReviewAnswer } from "@/lib/ai/output-schema";
import { sinceKey } from "@/lib/ai/anchor";
import { parsePatch } from "@/lib/pr/patch";
import type { RestFileItem } from "@/server/github/schemas";
import type { RunHandle, StartRunInput } from "@/server/ai/copilot-run";
import { cannedFetchIssues, cannedJiraReady } from "@/server/issues/canned";
import type { ReviewDeps } from "./run";

// The review run of the FIXTURE STACK (end-to-end tests, Lighthouse, the Hallmark gate): GitHub is the
// local fixture server and Copilot is this canned answer, so no git, no clone and no AI run happens
// (the same idea as the canned model list and the canned Copilot check). Selected only when
// SANCTUM_FIXTURE_TOOLS is set, which a real install never sets. The answer is built from the diff
// the run was given, so it fits whichever fixture PR is open: one finding on the first added line of
// up to three files, and one made-up finding outside the diff that the app must drop and report.

const STEP_MS = Number(process.env.SANCTUM_FIXTURE_REVIEW_MS ?? 700);
// The fixture PRs are small next to the real batch budget; this keeps the 300-file one in several batches.
const BATCH_CHARS = 60_000;

function pathsOf(prompt: string): string[] {
  return [
    ...prompt.matchAll(/^### File: (.+?)(?: \(renamed from .*\))?$/gm),
  ].map((m) => m[1]);
}

function ruleOf(prompt: string): string | null {
  return /^## Rule 1: (.+)$/m.exec(prompt)?.[1] ?? null;
}

function firstAddedLine(patch: string): number | null {
  for (const hunk of parsePatch(patch))
    for (const line of hunk.lines)
      if (line.kind === "add" && line.newLine !== null) return line.newLine;
  return null;
}

function answerFor(
  prompt: string,
  files: RestFileItem[],
  sinceRight?: ReadonlySet<string>,
): ReviewAnswer {
  const rule = ruleOf(prompt);
  const findings: ReviewAnswer["findings"] = [];
  const severities = ["major", "minor", "nit"] as const;
  for (const path of pathsOf(prompt)) {
    if (findings.length >= 3) break;
    const patch = files.find((f) => f.filename === path)?.patch;
    const line = patch ? firstAddedLine(patch) : null;
    if (line === null) continue;
    const index = findings.length;
    findings.push({
      path,
      line,
      side: "RIGHT",
      severity: severities[index],
      rule: index === 0 ? rule : null,
      explanation:
        "A canned finding for the fixture stack: this line was added in the pull request.",
      // Feature 011: when the prompt lists a linked issue, the first finding names its key like a real one would.
      comment:
        index === 0 && prompt.includes("issues/ABC-7.md")
          ? "ABC-7: canned review comment 1, please check this added line against the issue."
          : `Canned review comment ${index + 1}: please check this added line.`,
      ...(index === 0 ? { suggestion: "const checked = true;" } : {}),
    });
  }
  const dropped: ReviewAnswer["dropped"] =
    findings.length > 0
      ? [
          {
            path: "src/not-in-this-pull-request.ts",
            line: 99,
            side: "RIGHT",
            reason: "line_not_in_diff",
          },
        ]
      : [];
  if (!sinceRight) return { findings, dropped };
  // A re-review keeps only findings on lines changed since my last review (the real run does the same).
  const kept = findings.filter((f) => sinceRight.has(sinceKey(f.path, f.line)));
  for (const f of findings)
    if (!kept.includes(f))
      dropped.push({
        path: f.path,
        line: f.line,
        side: f.side,
        reason: "since_range",
      });
  return { findings: kept, dropped };
}

export function cannedReviewDeps(base: ReviewDeps): ReviewDeps {
  let seen: RestFileItem[] = [];
  return {
    ...base,
    batchDiffChars: BATCH_CHARS,
    // Feature 011: the issues come from canned data; whether the repository is ticked is the real setting.
    fetchIssues: cannedFetchIssues,
    jiraBaseUrl: () =>
      cannedJiraReady() ? "https://jira.example.invalid" : null,
    async fetchFiles(ref) {
      const result = await base.fetchFiles(ref);
      seen = result.files;
      return result;
    },
    // The fixture GitHub holds my earlier reviews (a test sets them); the range lines are made up: every
    // added line except the first one of the first file, so one finding is dropped as outside the range.
    async sinceLines() {
      const keys = new Set<string>();
      seen.forEach((file, index) => {
        if (!file.patch) return;
        let first = true;
        for (const hunk of parsePatch(file.patch))
          for (const line of hunk.lines) {
            if (line.kind !== "add" || line.newLine === null) continue;
            if (index === 0 && first) {
              first = false;
              continue;
            }
            keys.add(sinceKey(file.filename, line.newLine));
          }
      });
      return keys;
    },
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
    startRun(input: StartRunInput): RunHandle {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let finish: (result: AiRunResult) => void = () => undefined;
      const meta = {
        kind: "review" as const,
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
          () =>
            resolve({
              ok: true,
              output: answerFor(
                input.prompt,
                seen,
                input.partition?.sinceRight,
              ),
              meta,
            }),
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
