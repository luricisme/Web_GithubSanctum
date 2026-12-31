import { visibleRows, scopeShowsNothing } from "@/lib/settings/scope";
import { now as clockNow } from "@/server/clock";
import { hasGithubToken } from "@/server/github";
import { logSafe } from "@/server/log";
import { getSettings, listRules } from "@/server/settings/store";
import {
  buildNotice,
  deriveState,
  timeLabel,
  type RunInfo,
} from "@/lib/inbox/derive";
import { formatExactDate } from "@/lib/inbox/format";
import { isDesktop } from "@/lib/desktop/bridge";
import { nextStepFor, sentenceFor, type ErrorCode } from "@/lib/inbox/messages";
import { toInboxRow } from "@/lib/inbox/rows";
import type { InboxView } from "@/lib/inbox/schema";
import type { ForcedNotice, InboxState } from "@/lib/inbox/state";
import {
  readKnownRepositories,
  readLastGoodRun,
  readLatestRuns,
  readOpenStates,
  readRows,
  type StoredRun,
} from "@/server/db/inbox-store";

const LINKS: InboxView["links"] = {
  connections: "/setup/connections",
  repositories: "/setup/repositories",
  schedule: "/setup/schedule",
};

const runInfo = (run: StoredRun): RunInfo => ({
  status: run.status as RunInfo["status"],
  errorCode: run.errorCode as RunInfo["errorCode"],
  retryAt: run.retryAt,
  finishedAt: run.finishedAt,
  ssoCount: run.failures?.ssoOrganizations?.length ?? 0,
  ssoOrganizations: run.failures?.ssoOrganizations ?? [],
});

function failureOf(run: StoredRun): NonNullable<InboxView["failure"]> {
  const code = run.errorCode as ErrorCode;
  const text = `${sentenceFor(code, {
    retryAtLabel: run.retryAt ? timeLabel(run.retryAt) : undefined,
  })} ${nextStepFor(code)}`;
  return { code, text };
}

// The installed app has no .env file or database to start by hand (feature 014).
const DATABASE_STOPPED =
  "The app's database has stopped, so nothing can be shown. Your data is kept.";

function emptyView(state: InboxState): InboxView {
  return {
    state,
    rows: [],
    repositories: { mine: [], review: [] },
    lastFetch: null,
    notice: null,
    failure:
      state === "service-down" && isDesktop()
        ? { code: "database_unavailable", text: DATABASE_STOPPED }
        : null,
    links: LINKS,
    running: false,
  };
}

/** A made-up latest run for `?notice=`, so each notice can be reviewed without causing a failure. */
function forcedRun(kind: ForcedNotice, at: Date): RunInfo {
  switch (kind) {
    case "out_of_date":
      return {
        status: "failed",
        errorCode: "network",
        retryAt: null,
        finishedAt: at,
        ssoCount: 0,
      };
    case "partial":
      return {
        status: "partial",
        errorCode: "sso_required",
        retryAt: null,
        finishedAt: at,
        ssoCount: 2,
        ssoOrganizations: ["acme", "globex"],
      };
    case "rate_limited":
      return {
        status: "failed",
        errorCode: "rate_limited",
        retryAt: new Date(at.getTime() + 60 * 60 * 1000),
        finishedAt: at,
        ssoCount: 0,
      };
  }
}

/**
 * Everything the home page shows, read from the local database (contracts/inbox-data-and-states.md).
 * A missing .env or an unreachable database becomes the `service-down` view, never an exception
 * and never a connection string or a stack trace (spec FR-023).
 */
export async function loadInboxView(
  forced?: InboxState,
  forcedNotice?: ForcedNotice,
): Promise<InboxView> {
  // Every forced state except the two that need the rows renders with no database at all, so the
  // addresses work even when the database is down.
  if (forced && forced !== "ready" && forced !== "empty-no-match") {
    return emptyView(forced);
  }
  try {
    const at = clockNow();
    const [{ settings }, rules, stored, known, runs, lastGood, openStates] =
      await Promise.all([
        getSettings(),
        listRules(),
        readRows(),
        readKnownRepositories(),
        readLatestRuns(5),
        readLastGoodRun(),
        readOpenStates(),
      ]);

    const typed = stored.map((pr) => ({
      ...pr,
      list: pr.list as "mine" | "review",
      reviewReason: pr.reviewReason as "requested" | "reviewed_changed" | null,
    }));
    const visible = visibleRows(typed, settings, rules);
    // The badge counts what others did after the last opening; a PR never opened has no badge.
    const rows = visible.map((pr) =>
      toInboxRow(pr, at, openStates.get(pr.nodeId) ?? null),
    );
    const repositories = (tab: "mine" | "review") =>
      [
        ...new Set(
          rows
            .filter((row) => row.tab === tab)
            .map((row) => `${row.repository.owner}/${row.repository.name}`),
        ),
      ].sort();

    const latest = runs[0];
    const latestFinished = runs.find((run) => run.status !== "running");
    const hasStoredRows = stored.length > 0;

    const state =
      forced === "empty-no-match"
        ? "empty-no-match"
        : deriveState({
            forced: undefined,
            hasToken: hasGithubToken(),
            hasStoredRows,
            visibleCount: rows.length,
            scopeEmpty: scopeShowsNothing(known, settings, rules),
            latest: latest ? runInfo(latest) : undefined,
            hasGoodRun: lastGood !== undefined,
          });
    const showsRows = state === "ready" || state === "empty-no-match";

    return {
      state,
      rows: showsRows ? rows : [],
      repositories: {
        mine: repositories("mine"),
        review: repositories("review"),
      },
      lastFetch: lastGood?.finishedAt
        ? {
            finishedAt: lastGood.finishedAt.toISOString(),
            finishedLabel: formatExactDate(lastGood.finishedAt),
            status: lastGood.status as "success" | "partial",
            errorCode: lastGood.errorCode as ErrorCode | null,
            retryAt: null,
          }
        : null,
      notice:
        state === "ready"
          ? buildNotice({
              latestFinished: forcedNotice
                ? forcedRun(forcedNotice, at)
                : latestFinished
                  ? runInfo(latestFinished)
                  : undefined,
              lastGoodAt: lastGood?.finishedAt ?? null,
              hasStoredRows,
              now: at,
            })
          : null,
      failure:
        state === "failed" && latestFinished?.errorCode
          ? failureOf(latestFinished)
          : null,
      links: LINKS,
      running: latest?.status === "running",
    };
  } catch (error) {
    logSafe("the inbox could not be loaded", error);
    return emptyView("service-down");
  }
}
