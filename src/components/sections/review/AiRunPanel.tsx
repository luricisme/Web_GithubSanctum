"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  cancelReviewRun,
  getRunPanel,
  retryFailedBatches,
  startReviewRun,
} from "@/app/pr/review-actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { RunPanelData } from "@/lib/review/actions";
import { MAX_INSTRUCTION, MAX_SCOPE_FILES, POLL_MS } from "@/lib/review/limits";
import { runStatusSchema, type RunStatusView } from "@/lib/review/schema";
import { StatusNote } from "../setup/StatusNote";
import { useDraft } from "./DraftProvider";
import { IssuesResultView, LinkedIssuesLine } from "./LinkedIssues";
import { RunProgress } from "./RunProgress";

// The AI run panel of the PR page (spec FR-001 to FR-008): model, rule sets, an optional instruction
// and file limit, and one button: Review with AI on a PR I did not write, Self-review on my own. It
// asks the server what a run needs (Copilot, the repos folder, a model) before it enables the button,
// starts the run in the background and polls its status. The findings land in the draft; the page is
// refreshed once the run ends. Nothing here is sent to GitHub.

type Props = {
  owner: string;
  repo: string;
  number: number;
  /** The changed files of the PR (paths), for "limit to these files". */
  files: string[];
  /**
   * The page was loaded from GitHub just now. A stored copy means GitHub is not answering, so the panel
   * does not ask it anything more: a review needs GitHub, and the page says so.
   */
  live?: boolean;
  /** The viewer wrote this PR; known on the server, so the note paints with the page. */
  self?: boolean;
};

type Phase =
  | { kind: "loading" }
  | { kind: "failed"; message: string }
  | { kind: "ready"; panel: RunPanelData };

async function readStatus(id: number): Promise<RunStatusView | null> {
  try {
    const response = await fetch(`/api/review/runs/${id}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const parsed = runStatusSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function AiRunPanel({
  owner,
  repo,
  number,
  files,
  live = true,
  self = false,
}: Props) {
  const id = useId();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(
    live
      ? { kind: "loading" }
      : {
          kind: "failed",
          message:
            "A review needs GitHub, and this page is showing a stored copy. Reload when GitHub answers again.",
        },
  );
  const [model, setModel] = useState("");
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [instruction, setInstruction] = useState("");
  const [scope, setScope] = useState<Set<string>>(new Set());
  const [range, setRange] = useState<"whole" | "since_last">("whole");
  const [restart, setRestart] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const { draft } = useDraft();
  const hasFindings = (draft?.comments ?? []).some(
    (c) => c.source === "ai" && c.state === "active",
  );
  const [runId, setRunId] = useState<number | null>(null);
  const [status, setStatus] = useState<RunStatusView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    const result = await getRunPanel({ owner, repo, number });
    if (!result.ok) {
      setPhase({ kind: "failed", message: result.message });
      return;
    }
    const panel = result.panel;
    setPhase({ kind: "ready", panel });
    setModel((current) =>
      panel.models.some((m) => m.id === current)
        ? current
        : (panel.defaultModel ?? panel.models[0]?.id ?? ""),
    );
    setTicked((current) =>
      current.size > 0
        ? current
        : new Set(panel.ruleSets.filter((s) => s.ticked).map((s) => s.id)),
    );
    setRange((current) => (panel.sinceLast?.available ? current : "whole"));
    if (panel.runningRunId !== null) setRunId(panel.runningRunId);
  }, [owner, repo, number]);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    // Asked once the page has settled, so reading GitHub for the panel never competes with the first paint.
    const ask = () =>
      void getRunPanel({ owner, repo, number }).then((result) => {
        if (!alive) return;
        if (!result.ok) {
          setPhase({ kind: "failed", message: result.message });
          return;
        }
        const panel = result.panel;
        setPhase({ kind: "ready", panel });
        setModel(panel.defaultModel ?? panel.models[0]?.id ?? "");
        setTicked(
          new Set(panel.ruleSets.filter((s) => s.ticked).map((s) => s.id)),
        );
        // "Only changes since my last review" is the default when it can be offered (spec FR-033).
        setRange(panel.sinceLast?.available ? "since_last" : "whole");
        if (panel.runningRunId !== null) setRunId(panel.runningRunId);
      });
    const timer = setTimeout(ask, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [owner, repo, number, live]);

  // Poll the running run until it ends; then refresh the page once so the draft shows the findings.
  useEffect(() => {
    if (runId === null) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const next = await readStatus(runId);
      if (!live) return;
      if (next) setStatus(next);
      if (next && next.status !== "running") {
        setRunId(null);
        setCancelling(false);
        router.refresh();
        void load();
        return;
      }
      timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [runId, router, load]);

  const panel = phase.kind === "ready" ? phase.panel : null;
  const running = runId !== null;
  const canRun =
    panel?.preflight.ok === true && model !== "" && !running && !starting;
  const label = panel?.mode === "self" ? "Self-review" : "Review with AI";

  const start = async () => {
    if (!panel) return;
    setError(null);
    setStatus(null);
    setStarting(true);
    const result = await startReviewRun({
      ref: { owner, repo, number },
      nodeId: panel.nodeId,
      mode: panel.mode,
      model,
      ruleSetIds: [...ticked],
      instruction: instruction.trim() === "" ? undefined : instruction,
      range,
      restart: hasFindings && restart ? true : undefined,
      files: scope.size > 0 ? [...scope] : undefined,
    });
    setStarting(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRunId(result.runId);
  };

  const retry = async (failedRun: number) => {
    setError(null);
    setStarting(true);
    const result = await retryFailedBatches({ runId: failedRun });
    setStarting(false);
    if (!result.ok) setError(result.message);
    else {
      setStatus(null);
      setRunId(result.runId);
    }
  };

  const cancel = async () => {
    if (runId === null) return;
    setCancelling(true);
    await cancelReviewRun({ runId });
  };

  const toggleRule = (ruleSet: number) =>
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(ruleSet)) next.delete(ruleSet);
      else next.add(ruleSet);
      return next;
    });
  const toggleFile = (path: string) =>
    setScope((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else if (next.size < MAX_SCOPE_FILES) next.add(path);
      return next;
    });

  const scopeCount = scope.size;
  const shownFiles = useMemo(() => files.slice(0, 3000), [files]);

  return (
    <section
      aria-labelledby={`${id}-title`}
      data-testid="ai-run-panel"
      data-ai-toolbar=""
      data-state={phase.kind}
      // While loading, keep the height the ready panel measures under 1024 px (about 562 px; re-measure when
      // the rows change) so the tabs and diff below do not jump (CLS). From 1024 px the ready panel is taller
      // (about 373 px) than this reserves; see the PR notes on spec FR-016 before raising it.
      className={cn(
        "flex flex-col gap-3 rounded-card bw-hair border-rule bg-paper p-3 shadow-soft",
        phase.kind === "loading" && "min-h-141 lg:min-h-24",
      )}
    >
      {/* Three rows, read top to bottom and tabbed in the same order: Model beside Rule sets (the chips
          wrap and scroll when there are many), then Instruction with the run button on its right, then
          what to review, earlier findings and the file limit under a rule. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id={`${id}-title`}
          className="m-0 flex items-center gap-2 text-base font-medium text-ink"
        >
          <span
            aria-hidden="true"
            className="inline-block size-3 bg-pastel-sky [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]"
          />
          AI review
        </h2>
        {/* Feature 011: what the run will load, in the heading row so the panel keeps its height. */}
        {panel ? <LinkedIssuesLine line={panel.linkedIssues} /> : null}
      </div>
      {panel ? (
        <>
          <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[14rem_minmax(0,1fr)]">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-model`}>Model</Label>
              <Select
                id={`${id}-model`}
                value={model}
                disabled={running || panel.models.length === 0}
                className="w-full"
                onChange={(event) => setModel(event.target.value)}
              >
                {panel.models.length === 0 ? (
                  <option value="">No model chosen</option>
                ) : null}
                {panel.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.usage ? ` (${m.usage})` : ""}
                  </option>
                ))}
              </Select>
            </div>
            <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
              <legend className="p-0 text-sm font-medium text-ink">
                Rule sets
              </legend>
              {panel.ruleSets.length === 0 ? (
                <p className="m-0 text-sm text-muted">
                  No rule set applies, so the review uses general good practice.{" "}
                  <Link
                    className="text-accent underline hover:text-ink"
                    href="/setup/rule-sets"
                  >
                    Add rules in Setup
                  </Link>
                </p>
              ) : (
                <ul className="m-0 flex max-h-24 list-none flex-wrap gap-2 overflow-y-auto p-0.5">
                  {panel.ruleSets.map((set) => (
                    <li
                      key={set.id}
                      className="flex items-center gap-2 rounded-pill bw-hair border-ink-rule bg-paper px-3 py-1 text-sm text-ink has-checked:border-transparent has-checked:bg-pastel-sky has-checked:text-on-pastel has-checked:[--color-focus:var(--color-on-pastel)]"
                    >
                      <input
                        id={`${id}-rs-${set.id}`}
                        type="checkbox"
                        className="size-4 accent-accent"
                        checked={ticked.has(set.id)}
                        disabled={running}
                        onChange={() => toggleRule(set.id)}
                      />
                      <label htmlFor={`${id}-rs-${set.id}`}>{set.name}</label>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          </div>

          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <div className="flex min-w-56 grow basis-72 flex-col gap-1">
              <Label htmlFor={`${id}-instruction`}>
                Instruction (optional)
              </Label>
              <Textarea
                id={`${id}-instruction`}
                value={instruction}
                maxLength={MAX_INSTRUCTION}
                disabled={running}
                rows={1}
                className="h-11 min-h-11! resize-none [field-sizing:fixed] lg:focus:h-28"
                placeholder="For example: security only, or keep the public API unchanged"
                onChange={(event) => setInstruction(event.target.value)}
              />
              <p className="m-0 text-xs text-muted">
                {instruction.length} of {MAX_INSTRUCTION} characters
              </p>
            </div>
            {/* Lifted by the counter's height so the button sits level with the text box. */}
            <Button
              type="button"
              className="mb-5"
              disabled={!canRun}
              onClick={start}
            >
              {starting ? "Starting…" : label}
            </Button>
          </div>
        </>
      ) : null}
      {panel ? (
        <div className="flex flex-wrap gap-x-8 gap-y-3 bw-t-hair border-rule pt-3 empty:hidden">
          {panel.sinceLast ? (
            panel.sinceLast.available ? (
              <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
                <legend className="p-0 text-sm font-medium text-ink">
                  What to review
                </legend>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="radio"
                    name={`${id}-range`}
                    className="size-4 accent-accent"
                    checked={range === "since_last"}
                    disabled={running}
                    onChange={() => setRange("since_last")}
                  />
                  Only changes since my last review (on{" "}
                  <code className="font-mono text-xs">
                    {panel.sinceLast.lastOid?.slice(0, 7)}
                  </code>
                  )
                </label>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="radio"
                    name={`${id}-range`}
                    className="size-4 accent-accent"
                    checked={range === "whole"}
                    disabled={running}
                    onChange={() => setRange("whole")}
                  />
                  The whole pull request
                </label>
              </fieldset>
            ) : panel.sinceLast.reason === "commit_gone" ? (
              <p className="m-0 text-sm text-muted">
                The commit of your last review is no longer available (the
                branch was rewritten), so only the whole pull request can be
                reviewed.
              </p>
            ) : null
          ) : null}

          {hasFindings ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
              <legend className="p-0 text-sm font-medium text-ink">
                Earlier findings in your draft
              </legend>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="radio"
                  name={`${id}-restart`}
                  className="size-4 accent-accent"
                  checked={!restart}
                  disabled={running}
                  onChange={() => setRestart(false)}
                />
                Keep them and add the new ones
              </label>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="radio"
                  name={`${id}-restart`}
                  className="size-4 accent-accent"
                  checked={restart}
                  disabled={running}
                  onChange={() => setRestart(true)}
                />
                Start the AI part over (your own, edited and pending comments
                stay)
              </label>
            </fieldset>
          ) : null}

          {shownFiles.length > 1 ? (
            <details
              className="min-w-0 grow basis-80 text-sm"
              onToggle={(event) => setFilesOpen(event.currentTarget.open)}
            >
              <summary className="cursor-pointer text-ink">
                Limit to some files
                {scopeCount > 0 ? ` (${scopeCount} selected)` : " (all files)"}
              </summary>
              {/* The list is only made when it is open: a PR of 300 files would otherwise cost 300 checkboxes on every load. */}
              <ul className="m-0 mt-2 flex max-h-48 list-none flex-col gap-1 overflow-auto p-1">
                {(filesOpen ? shownFiles : []).map((path, index) => (
                  <li key={path} className="flex items-center gap-2">
                    <input
                      id={`${id}-f-${index}`}
                      type="checkbox"
                      className="size-4 shrink-0 accent-accent"
                      checked={scope.has(path)}
                      disabled={running}
                      onChange={() => toggleFile(path)}
                    />
                    <label
                      htmlFor={`${id}-f-${index}`}
                      className="min-w-0 font-mono text-xs break-all"
                    >
                      {path}
                    </label>
                  </li>
                ))}
              </ul>
              {scopeCount >= MAX_SCOPE_FILES ? (
                <p className="m-0 mt-1 text-xs text-muted">
                  At most {MAX_SCOPE_FILES} files can be chosen.
                </p>
              ) : null}
            </details>
          ) : null}
        </div>
      ) : null}

      {phase.kind === "loading" ? (
        <p className="m-0 text-sm text-muted" role="status">
          Checking what a review needs…
        </p>
      ) : null}
      {self ? (
        <p className="m-0 text-sm text-muted">
          Your own PR: findings are never sent to GitHub.
        </p>
      ) : null}
      {phase.kind === "failed" ? (
        <StatusNote kind="error">{phase.message}</StatusNote>
      ) : null}

      {panel ? (
        <>
          {!panel.preflight.ok ? (
            <StatusNote kind="info">
              {panel.preflight.message}{" "}
              <Link
                className="text-accent underline hover:text-ink"
                href={panel.preflight.link}
              >
                Open Setup
              </Link>
            </StatusNote>
          ) : null}
        </>
      ) : null}

      {error ? <StatusNote kind="error">{error}</StatusNote> : null}

      {running && status ? (
        <RunProgress
          status={status}
          cancelling={cancelling}
          onCancel={cancel}
        />
      ) : running ? (
        <p className="m-0 text-sm text-muted" role="status">
          A review is running…
        </p>
      ) : null}

      {!running && status ? (
        <RunResult status={status} onRetry={retry} />
      ) : null}
    </section>
  );
}

function RunResult({
  status,
  onRetry,
}: {
  status: RunStatusView;
  onRetry: (runId: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2" data-testid="run-result">
      {status.status === "done" ? (
        <StatusNote kind="success">
          {status.keptCount === 0
            ? "The review finished and found nothing to raise."
            : `The review finished: ${status.keptCount} ${status.keptCount === 1 ? "finding was" : "findings were"} added to your draft.`}
        </StatusNote>
      ) : null}
      {status.status === "cancelled" ? (
        <StatusNote kind="info">
          The review was cancelled.{" "}
          {status.keptCount > 0
            ? `${status.keptCount} ${status.keptCount === 1 ? "finding" : "findings"} from the finished batches stay in your draft.`
            : "Nothing was added to your draft."}
        </StatusNote>
      ) : null}
      {status.status === "failed" && status.failure ? (
        <StatusNote kind="error">
          {status.failure.message} {status.failure.next}
        </StatusNote>
      ) : null}
      {status.noRules ? (
        <StatusNote kind="info">
          No rules were applied: the review used general good practice.
        </StatusNote>
      ) : null}
      <IssuesResultView issues={status.issues} />
      {status.dropped.length > 0 ? (
        <div>
          <StatusNote kind="info">
            {status.dropped.length}{" "}
            {status.dropped.length === 1 ? "finding was" : "findings were"}{" "}
            dropped because {status.dropped.length === 1 ? "it is" : "they are"}{" "}
            not on changed lines.
          </StatusNote>
          <details className="mt-1 text-sm">
            <summary className="cursor-pointer text-ink">Show which</summary>
            <ul className="m-0 list-none p-0 font-mono text-xs">
              {status.dropped.map((d, index) => (
                <li key={index} className="break-all">
                  {d.path}:{d.line} (
                  {d.side === "LEFT" ? "old side" : "new side"})
                </li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}
      {status.partialFiles > 0 ? (
        <StatusNote kind="info">
          {status.partialFiles}{" "}
          {status.partialFiles === 1 ? "file was" : "files were"} too large to
          review in full.
        </StatusNote>
      ) : null}
      {status.failedBatches.length > 0 ? (
        <div className="flex flex-col gap-1">
          <StatusNote kind="error">
            {status.failedBatches.length === 1
              ? "One part"
              : `${status.failedBatches.length} parts`}{" "}
            of the review did not finish:{" "}
            {status.failedBatches
              .flatMap((b) => b.files)
              .slice(0, 8)
              .join(", ")}
            {status.failedBatches.flatMap((b) => b.files).length > 8
              ? ", …"
              : ""}
          </StatusNote>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onRetry(status.id)}
            >
              Retry failed batches
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
