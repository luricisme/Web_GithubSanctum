"use client";

import type { ReactNode } from "react";
import {
  issueNoticeText,
  issueReasonText,
  leftOutKeysText,
  leftOutLinkedText,
} from "@/lib/issues/status";
import type {
  IssuesResult,
  LinkedIssuesLine as Line,
} from "@/lib/issues/schema";
import { StatusNote } from "../setup/StatusNote";

// Feature 011 (specs/011-linked-issues/contracts/setup-and-panel.md, "Run panel"): the keys a run will load,
// shown before it, and what was loaded, which defects are open and what failed, shown after it. Both take
// only keys, types, statuses, reasons and counts; no issue text ever reaches the browser. There is no
// control here: keys cannot be edited and the feature is not switched per run (spec FR-023).

const Key = ({ children }: { children: ReactNode }) => (
  <code className="font-mono">{children}</code>
);

/** "Linked issues: ABC-7, AUTO-9", found on this machine before the run; nothing for a repository that is off. */
export function LinkedIssuesLine({ line }: { line: Line }) {
  if (line === null) return null;
  return (
    <p className="m-0 text-sm text-ink-2" data-testid="linked-issues-line">
      Linked issues:{" "}
      {line.keys === null ? (
        "will be looked up when the review starts."
      ) : line.keys.length === 0 ? (
        "none found in this pull request."
      ) : (
        <>
          {line.keys.map((key, index) => (
            <span key={key}>
              {index > 0 ? ", " : ""}
              <Key>{key}</Key>
            </span>
          ))}
          {line.leftOut > 0
            ? ` and ${line.leftOut} more not used (limit 20)`
            : ""}
        </>
      )}
    </p>
  );
}

function IssueLink({ url, issueKey }: { url: string; issueKey: string }) {
  return url === "" ? (
    <Key>{issueKey}</Key>
  ) : (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="font-mono text-accent underline hover:text-ink"
    >
      {issueKey}
    </a>
  );
}

/** A long list folds behind a disclosure; a list of failures stays open (the panel's own <details> pattern). */
function Folding({
  count,
  open,
  label,
  children,
}: {
  count: number;
  open: boolean;
  label: string;
  children: ReactNode;
}) {
  if (count <= 10) return <>{children}</>;
  return (
    <details open={open} className="text-sm">
      <summary className="cursor-pointer text-ink">{label}</summary>
      {children}
    </details>
  );
}

/** What a finished run loaded; nothing when no issues were loaded for it. */
export function IssuesResultView({ issues }: { issues: IssuesResult | null }) {
  if (issues === null) return null;
  const defects = issues.loaded.filter((i) => i.openDefect);
  const hasNotes =
    issues.notices.length > 0 ||
    issues.leftOutKeys > 0 ||
    issues.leftOutLinked > 0;
  if (issues.loaded.length === 0 && issues.failed.length === 0 && !hasNotes)
    return null;
  return (
    <div className="flex flex-col gap-2" data-testid="linked-issues-result">
      {issues.loaded.length > 0 ? (
        <section aria-labelledby="li-loaded" className="flex flex-col gap-1">
          <h3 id="li-loaded" className="m-0 text-sm font-medium text-ink">
            Linked issues loaded ({issues.loaded.length})
          </h3>
          <Folding
            count={issues.loaded.length}
            open={false}
            label={`Show the ${issues.loaded.length} issues`}
          >
            <ul
              aria-label="Linked issues loaded"
              className="m-0 flex list-none flex-col gap-0.5 p-0 text-sm text-ink-2"
            >
              {issues.loaded.map((issue) => (
                <li key={issue.key}>
                  <IssueLink url={issue.url} issueKey={issue.key} /> ·{" "}
                  {issue.type} · {issue.status}
                  {issue.linkedFrom ? (
                    <>
                      {" "}
                      · linked from <Key>{issue.linkedFrom}</Key>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          </Folding>
        </section>
      ) : null}
      {defects.length > 0 ? (
        <section aria-labelledby="li-defects" className="flex flex-col gap-1">
          <h3 id="li-defects" className="m-0 text-sm font-medium text-ink">
            Open defects ({defects.length})
          </h3>
          <ul
            aria-label="Open defects"
            className="m-0 flex list-none flex-col gap-0.5 p-0 text-sm text-ink-2"
          >
            {defects.map((issue) => (
              <li key={issue.key}>
                <IssueLink url={issue.url} issueKey={issue.key} /> ·{" "}
                {issue.type} · {issue.status}
                {issue.linkedFrom ? (
                  <>
                    {" "}
                    · linked from <Key>{issue.linkedFrom}</Key>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {issues.failed.length > 0 ? (
        <section aria-labelledby="li-failed" className="flex flex-col gap-1">
          <h3 id="li-failed" className="m-0 text-sm font-medium text-ink">
            Not loaded ({issues.failed.length})
          </h3>
          <Folding
            count={issues.failed.length}
            open
            label={`Show the ${issues.failed.length} issues that were not loaded`}
          >
            <ul
              aria-label="Issues not loaded"
              className="m-0 flex list-none flex-col gap-0.5 p-0 text-sm text-ink-2"
            >
              {issues.failed.map((failure) => (
                <li key={failure.key}>
                  <Key>{failure.key}</Key>: {issueReasonText(failure.reason)}
                </li>
              ))}
            </ul>
          </Folding>
        </section>
      ) : null}
      {issues.notices.map((notice) => (
        <StatusNote key={notice} kind="info">
          {issueNoticeText(notice)}
        </StatusNote>
      ))}
      {issues.leftOutKeys > 0 ? (
        <StatusNote kind="info">
          {leftOutKeysText(issues.leftOutKeys)}
        </StatusNote>
      ) : null}
      {issues.leftOutLinked > 0 ? (
        <StatusNote kind="info">
          {leftOutLinkedText(issues.leftOutLinked)}
        </StatusNote>
      ) : null}
    </div>
  );
}
