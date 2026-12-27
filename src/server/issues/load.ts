import { getZephyrCredentials } from "@/lib/env";
import { issueToMarkdown } from "@/lib/issues/markdown";
import {
  isIssueKey,
  MAX_LINKED_ISSUES,
  type FoundKey,
  type IssueFailure,
  type IssueFailureReason,
  type IssueNotice,
  type LoadedIssue,
} from "@/lib/issues/schema";
import { JiraError, type JiraDeps } from "./client";
import { getIssue, getMyself, searchLinked, toLoadedIssue } from "./jira";
import { getTestSteps } from "./zephyr";

// The issues stage of a review run (specs/011-linked-issues/research.md R4). Loads each found issue, then
// the issues linked to them one step further, 4 requests at a time, inside one time budget. It never
// throws because of Jira: a problem is a failure or a notice in the result.

export type FetchLinkedIssuesInput = {
  found: readonly FoundKey[];
  /** The run's cancel signal. */
  signal?: AbortSignal;
  /** The whole stage; default 60 s (spec FR-014). */
  budgetMs?: number;
  concurrency?: number;
  linkedCap?: number;
};

export type LoadResult = {
  issues: LoadedIssue[];
  failures: IssueFailure[];
  notices: IssueNotice[];
  leftOutLinked: number;
};

export const STAGE_BUDGET_MS = 60_000;
const NOT_FILES = new Set(["diff", "branch", "title", "body"]);

const reasonOf = (error: unknown): IssueFailureReason | "cancelled" => {
  if (error instanceof JiraError) {
    switch (error.code) {
      case "unauthorized":
      case "forbidden":
      case "not_found":
      case "timed_out":
        return error.code;
      case "cancelled":
        return "cancelled";
      default:
        return "unavailable";
    }
  }
  return "unavailable";
};

export async function fetchLinkedIssues(
  input: FetchLinkedIssuesInput,
  deps?: JiraDeps,
): Promise<LoadResult> {
  const budget = new AbortController();
  const timer = setTimeout(
    () => budget.abort("timed_out"),
    input.budgetMs ?? STAGE_BUDGET_MS,
  );
  const onCancel = () => budget.abort("cancelled");
  if (input.signal?.aborted) onCancel();
  else input.signal?.addEventListener("abort", onCancel, { once: true });
  const request = { signal: budget.signal, deps };

  const failures: IssueFailure[] = [];
  const notices = new Set<IssueNotice>();
  const state = { unauthorized: false };
  const zephyr = deps?.zephyr ?? getZephyrCredentials();
  // the Zephyr token names the Jira account; asked for once, and only when a Test issue needs it
  let myself: ReturnType<typeof getMyself> | undefined;
  const fail = (
    key: string,
    reason: IssueFailureReason | "cancelled",
    origin: "found" | "linked",
  ) => {
    if (reason === "cancelled") return; // the run is ending: nothing to report
    if (reason === "unauthorized") {
      state.unauthorized = true;
      notices.add("unauthorized");
    }
    if (reason === "timed_out") notices.add("timed_out");
    failures.push({
      key,
      reason,
      origin,
      // a found key that Jira does not know was most likely caught by mistake (spec FR-009)
      silent: origin === "found" && reason === "not_found",
    });
  };

  try {
    // 1. the issues the PR names
    const issues: (LoadedIssue | undefined)[] = new Array(input.found.length);
    let next = 0;
    const worker = async () => {
      while (next < input.found.length) {
        const index = next++;
        const found = input.found[index];
        if (state.unauthorized) {
          fail(found.key, "unauthorized", "found");
          continue;
        }
        if (budget.signal.aborted) {
          fail(
            found.key,
            budget.signal.reason === "timed_out" ? "timed_out" : "cancelled",
            "found",
          );
          continue;
        }
        try {
          const raw = await getIssue(found.key, request);
          const issue = toLoadedIssue(raw, {
            origin: "found",
            linkedFrom: null,
            sourceFiles: found.sources.filter((s) => !NOT_FILES.has(s)),
          });
          if (issue.type.toLowerCase() === "test" && zephyr) {
            try {
              const projectId = raw.fields.project?.id;
              if (!raw.id || !projectId) throw new Error("no Jira ids");
              myself ??= getMyself(request);
              issue.steps = await getTestSteps(
                {
                  issueId: raw.id,
                  projectId,
                  accountId: (await myself).accountId,
                  credentials: zephyr,
                },
                request,
              );
            } catch {
              notices.add("zephyr_failed");
            }
          }
          issues[index] = issue;
        } catch (error) {
          fail(found.key, reasonOf(error), "found");
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.max(1, input.concurrency ?? 4) }, worker),
    );
    const foundIssues = issues.filter((i): i is LoadedIssue => Boolean(i));

    // 2. the issues linked to them, one step only
    const wanted = new Map<string, { key: string; relation: string }>();
    const known = new Set(input.found.map((f) => f.key));
    for (const issue of foundIssues)
      for (const link of issue.links)
        if (
          isIssueKey(link.key) &&
          !known.has(link.key) &&
          !wanted.has(link.key)
        )
          wanted.set(link.key, { key: issue.key, relation: link.relation });
    const cap = input.linkedCap ?? MAX_LINKED_ISSUES;
    const keys = [...wanted.keys()].slice(0, cap);
    const leftOutLinked = Math.max(0, wanted.size - keys.length);
    const linked: LoadedIssue[] = [];
    if (keys.length > 0 && !state.unauthorized && !budget.signal.aborted) {
      try {
        const raws = await searchLinked(keys, request);
        const byKey = new Map(raws.map((r) => [r.key, r]));
        for (const key of keys) {
          const raw = byKey.get(key);
          const from = wanted.get(key)!;
          if (!raw) {
            fail(key, "not_found", "linked");
            continue;
          }
          const parent = foundIssues.find((i) => i.key === from.key);
          linked.push(
            toLoadedIssue(raw, {
              origin: "linked",
              linkedFrom: from,
              sourceFiles: parent?.sourceFiles ?? [],
            }),
          );
        }
      } catch (error) {
        for (const key of keys) fail(key, reasonOf(error), "linked");
      }
    } else if (keys.length > 0) {
      const reason = state.unauthorized
        ? "unauthorized"
        : budget.signal.reason === "timed_out"
          ? "timed_out"
          : "cancelled";
      for (const key of keys) fail(key, reason, "linked");
    }

    const all = [...foundIssues, ...linked];
    for (const issue of all) issue.markdown = issueToMarkdown(issue);
    return {
      issues: all,
      failures,
      notices: [...notices],
      leftOutLinked,
    };
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener("abort", onCancel);
  }
}
