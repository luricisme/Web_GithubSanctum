import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import {
  linkedIssuesOn,
  readLinkedIssueRepos,
  setLinkedIssueRepo,
} from "@/server/settings/linked-issues";

// Feature 011, FR-003: the per-repository setting persists and survives the rebuild of the inbox's own list.
const db = getDb();
const reset = async () => {
  await db.execute(sql`delete from linked_issue_repos`);
  await db.execute(sql`delete from known_repositories`);
};
beforeEach(reset);
afterAll(async () => {
  await reset();
  await db.$client.end();
});

it("ticks and unticks by owner and name, ignoring letter case", async () => {
  await setLinkedIssueRepo("Acme", "Web", true);
  expect(await linkedIssuesOn("acme", "WEB")).toBe(true);
  expect(await readLinkedIssueRepos()).toEqual(["acme/web"]);
  await setLinkedIssueRepo("ACME", "web", false);
  expect(await linkedIssuesOn("Acme", "Web")).toBe(false);
});

it("ticking twice and unticking something never ticked are harmless", async () => {
  await setLinkedIssueRepo("acme", "web", true);
  await setLinkedIssueRepo("Acme", "Web", true);
  await setLinkedIssueRepo("acme", "other", false);
  expect(await readLinkedIssueRepos()).toEqual(["acme/web"]);
});

it("keeps the setting when the inbox list of repositories is rebuilt", async () => {
  await setLinkedIssueRepo("acme", "web", true);
  await db.execute(sql`delete from known_repositories`);
  await db.execute(sql`delete from pull_requests`);
  expect(await linkedIssuesOn("acme", "web")).toBe(true);
});
