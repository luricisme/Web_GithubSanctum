import { z } from "zod";

// The Jira responses the app uses, parsed with Zod (constitution XIV). Unknown fields are ignored; the
// required ones are what every issue needs. Text fields may be a wiki-markup string (API v2) or an ADF
// document (API v3), so they stay loose here and `plain()` reduces them.

const richText = z
  .union([z.string(), z.record(z.string(), z.unknown()), z.null()])
  .optional();

export const myselfSchema = z.object({
  accountId: z.string().min(1),
  displayName: z.string(),
});

const linkedKey = z.object({ key: z.string() });

export const issueSchema = z.object({
  key: z.string(),
  fields: z.object({
    summary: z.string(),
    status: z.object({ name: z.string() }),
    issuetype: z.object({ name: z.string() }),
    resolution: z.object({ name: z.string() }).nullable().optional(),
    labels: z.array(z.string()).optional(),
    description: richText,
    comment: z
      .object({
        comments: z.array(
          z.object({
            author: z.object({ displayName: z.string() }).nullable().optional(),
            created: z.string().optional(),
            body: richText,
          }),
        ),
      })
      .optional(),
    issuelinks: z
      .array(
        z.object({
          type: z.object({
            inward: z.string().optional(),
            outward: z.string().optional(),
          }),
          inwardIssue: linkedKey.optional(),
          outwardIssue: linkedKey.optional(),
        }),
      )
      .optional(),
  }),
});
export type JiraIssue = z.infer<typeof issueSchema>;

export const searchSchema = z.object({
  issues: z.array(issueSchema),
  nextPageToken: z.string().optional(),
});
