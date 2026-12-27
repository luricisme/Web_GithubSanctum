import { isOpenDefect } from "@/lib/issues/defects";
import { isIssueKey, type LoadedIssue } from "@/lib/issues/schema";
import { jiraGetJson, type JiraRequest } from "./client";
import { plain } from "./plain";
import {
  issueSchema,
  myselfSchema,
  searchSchema,
  type JiraIssue,
} from "./schemas";

// The Jira operations (specs/011-linked-issues/contracts/jira-module.md, "Operations"). Read-only GETs.
// `{key}` is interpolated only after it matches the key pattern, and so is every key of the JQL list.

const ISSUE_FIELDS =
  "summary,description,status,issuetype,resolution,labels,comment,issuelinks,project";
const LINKED_FIELDS =
  "summary,status,issuetype,resolution,description,comment,issuelinks";

export function getMyself(request: JiraRequest) {
  return jiraGetJson("/rest/api/2/myself", myselfSchema, request);
}

export function getIssue(
  key: string,
  request: JiraRequest,
): Promise<JiraIssue> {
  if (!isIssueKey(key)) throw new Error("not an issue key");
  return jiraGetJson(
    `/rest/api/2/issue/${key}?fields=${ISSUE_FIELDS}`,
    issueSchema,
    request,
  );
}

/** One request for all linked issues (at most 50 keys). Keys that fail the pattern are not sent. */
export async function searchLinked(
  keys: readonly string[],
  request: JiraRequest,
): Promise<JiraIssue[]> {
  const safe = keys.filter(isIssueKey);
  if (safe.length === 0) return [];
  const jql = encodeURIComponent(`key in (${safe.join(",")})`);
  const result = await jiraGetJson(
    `/rest/api/3/search/jql?jql=${jql}&fields=${LINKED_FIELDS}&maxResults=${safe.length}`,
    searchSchema,
    request,
  );
  return result.issues;
}

const cut = (text: string, max: number) =>
  text.length > max ? text.slice(0, max) : text;

export type MapOptions = {
  origin: "found" | "linked";
  linkedFrom: { key: string; relation: string } | null;
  sourceFiles: string[];
};

/** A Jira issue as the app keeps it, with the cut lengths of data-model.md. `markdown` is filled by the caller. */
export function toLoadedIssue(
  issue: JiraIssue,
  options: MapOptions,
): LoadedIssue {
  const found = options.origin === "found";
  const f = issue.fields;
  const type = cut(f.issuetype.name, 60);
  const resolution = f.resolution?.name ? cut(f.resolution.name, 60) : null;
  const comments = (f.comment?.comments ?? [])
    .slice(found ? -10 : -3)
    .map((c) => ({
      author: cut(c.author?.displayName ?? "unknown", 200),
      created: cut(c.created ?? "", 40),
      text: cut(plain(c.body), 2048),
    }));
  const links = (f.issuelinks ?? []).flatMap((link) => {
    if (link.outwardIssue && isIssueKey(link.outwardIssue.key))
      return [
        {
          key: link.outwardIssue.key,
          relation: cut(link.type.outward ?? "relates to", 100),
        },
      ];
    if (link.inwardIssue && isIssueKey(link.inwardIssue.key))
      return [
        {
          key: link.inwardIssue.key,
          relation: cut(link.type.inward ?? "relates to", 100),
        },
      ];
    return [];
  });
  return {
    key: issue.key,
    origin: options.origin,
    linkedFrom: options.linkedFrom
      ? {
          key: options.linkedFrom.key,
          relation: cut(options.linkedFrom.relation, 100),
        }
      : null,
    type,
    status: cut(f.status.name, 60),
    resolution,
    summary: cut(f.summary, 300),
    labels: (f.labels ?? []).slice(0, 20).map((l) => cut(l, 60)),
    description: cut(plain(f.description), found ? 8192 : 2048),
    comments,
    links,
    steps: null,
    sourceFiles: options.sourceFiles,
    openDefect: isOpenDefect(type, resolution),
    markdown: "",
  };
}
