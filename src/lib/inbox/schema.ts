import { z } from "zod";

export const CI_STATES = ["passing", "failing", "pending", "none"] as const;
export const REVIEW_STATES = [
  "approved",
  "changes_requested",
  "pending",
] as const;
export const PR_LABELS = ["draft", "new", "changed_since_my_review"] as const;

export type CiState = (typeof CI_STATES)[number];
export type ReviewState = (typeof REVIEW_STATES)[number];
export type PrLabel = (typeof PR_LABELS)[number];

const nonEmpty = z.string().min(1);
const count = z.number().int().min(0);

export const samplePrSchema = z
  .object({
    id: nonEmpty,
    tab: z.enum(["mine", "review"]),
    title: z.string().min(1).max(300),
    number: z.number().int().min(1),
    repository: z.object({ owner: nonEmpty, name: nonEmpty }),
    author: z.object({ login: nonEmpty }),
    branch: z.object({ head: nonEmpty, base: nonEmpty }),
    isDraft: z.boolean(),
    ci: z.enum(CI_STATES),
    review: z.enum(REVIEW_STATES),
    labels: z.array(z.enum(PR_LABELS)),
    unresolvedThreads: count,
    changedFiles: count,
    additions: count,
    deletions: count,
    updatedOffsetMinutes: count,
  })
  .superRefine((pr, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", path: ["labels"], message });
    if (new Set(pr.labels).size !== pr.labels.length) {
      issue("each label appears at most once");
    }
    if (pr.labels.includes("draft") !== pr.isDraft) {
      issue("the draft label is present exactly when isDraft is true");
    }
    if (pr.labels.includes("changed_since_my_review") && pr.tab !== "review") {
      issue("changed_since_my_review is only valid on the review tab");
    }
  });

export type SamplePr = z.infer<typeof samplePrSchema>;
