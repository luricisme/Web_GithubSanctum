import { z } from "zod";
import { errorCodeSchema } from "./messages";
import { FORCED_STATES } from "./state";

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

// What others did on a PR since I last opened it, per kind, each capped at 100 (feature 004).
export const newActivitySchema = z.object({
  comments: count,
  reviews: count,
  commits: count,
});
export type NewActivity = z.infer<typeof newActivitySchema>;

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
    newActivity: newActivitySchema.default({
      comments: 0,
      reviews: 0,
      commits: 0,
    }),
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

// The row the real inbox shows (data-model.md "View models"): the sample shape plus the PR's GitHub
// address and times worded on the server, so client and server markup match. There is no `new`
// label in this feature (feature 004); `changed_since_my_review` marks a reviewed PR with new commits.
export const inboxRowSchema = samplePrSchema
  .safeExtend({
    labels: z.array(z.enum(["draft", "changed_since_my_review"])),
    url: z.string().startsWith("https://github.com/"),
    updatedAt: z.iso.datetime(),
    updatedLabel: nonEmpty,
    updatedExact: nonEmpty,
    reviewReason: z.enum(["requested", "reviewed_changed"]).nullable(),
  })
  .superRefine((row, ctx) => {
    const changed = row.labels.includes("changed_since_my_review");
    if (changed !== (row.reviewReason === "reviewed_changed")) {
      ctx.addIssue({
        code: "custom",
        path: ["labels"],
        message:
          "changed_since_my_review is present exactly when the PR was reviewed and then changed",
      });
    }
  });

export type InboxRow = z.infer<typeof inboxRowSchema>;

export const inboxStateSchema = z.enum(["ready", ...FORCED_STATES]);

const noticeSchema = z.object({
  kind: z.enum(["out_of_date", "partial", "rate_limited"]),
  code: errorCodeSchema,
  text: nonEmpty,
  retryAt: z.iso.datetime().nullable(),
  // How long the limit still lasts, by the server's clock, so the browser counts down without
  // comparing its own clock with the server's.
  retryInMs: z.number().int().nonnegative().nullable(),
});

export const inboxViewSchema = z.object({
  state: inboxStateSchema,
  rows: z.array(inboxRowSchema),
  repositories: z.object({
    mine: z.array(z.string()),
    review: z.array(z.string()),
  }),
  lastFetch: z
    .object({
      finishedAt: z.iso.datetime(),
      finishedLabel: nonEmpty,
      status: z.enum(["success", "partial", "failed"]),
      errorCode: errorCodeSchema.nullable(),
      retryAt: z.iso.datetime().nullable(),
    })
    .nullable(),
  notice: noticeSchema.nullable(),
  // The reason for the `failed` state in plain words; null in every other state.
  failure: z.object({ code: errorCodeSchema, text: nonEmpty }).nullable(),
  links: z.object({
    connections: z.string(),
    repositories: z.string(),
    schedule: z.string(),
  }),
  running: z.boolean(),
});

export type InboxView = z.infer<typeof inboxViewSchema>;
