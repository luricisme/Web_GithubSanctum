import { z } from "zod";
import { ownerSchema, repoNameSchema } from "@/lib/settings/schema";

/** The input of the `setLinkedIssues` server action (contracts/setup-and-panel.md). Strict, lower-cased. */
export const setLinkedIssuesInput = z
  .object({ owner: ownerSchema, name: repoNameSchema, on: z.boolean() })
  .strict();
