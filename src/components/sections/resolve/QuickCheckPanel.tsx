"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { runQuickCheck } from "@/app/pr/resolve-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { POLL_MS } from "@/lib/resolve/schema";
import { StatusNote } from "../setup/StatusNote";
import { useResolve } from "./ResolveProvider";

const WORD = { passed: "Passed", failed: "Failed", timed_out: "Timed out" };

// The quick check of the repository, run only when I press the button (spec FR-012). A failing check is shown,
// never hidden, and never stops me from committing; a result is marked out of date once the worktree changes.
export function QuickCheckPanel() {
  const ctx = useResolve();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = ctx?.panel?.quickCheck.running ?? false;
  const status = ctx?.panel?.quickCheck.status ?? null;
  const reload = ctx?.reload;
  const announce = ctx?.announce;
  const wasRunning = useRef(false);

  // The check runs on the server; ask until it is done. The panel is replaced each time, so this re-arms.
  useEffect(() => {
    if (!running) {
      if (wasRunning.current && status)
        announce?.(`Quick check ${WORD[status]}.`);
      wasRunning.current = false;
      return;
    }
    wasRunning.current = true;
    const timer = setInterval(() => void reload?.(), POLL_MS);
    return () => clearInterval(timer);
  }, [running, status, reload, announce]);

  if (!ctx?.panel) return null;
  const { quickCheck } = ctx.panel;

  const run = async () => {
    setBusy(true);
    setError(null);
    const result = await runQuickCheck({
      owner: ctx.pr.owner,
      repo: ctx.pr.repo,
      number: ctx.pr.number,
    });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    ctx.setState({ ...ctx.panel!, quickCheck: result.quickCheck });
    if (!result.quickCheck.running && result.quickCheck.status)
      ctx.announce(`Quick check ${WORD[result.quickCheck.status]}.`);
  };

  if (!quickCheck.configured)
    return (
      <p className="m-0 text-xs text-muted">
        No quick check is set for this repository.{" "}
        <Link
          href="/setup/repositories"
          className="text-accent underline hover:text-ink"
        >
          Add one in Setup
        </Link>
        .
      </p>
    );

  return (
    <div className="flex flex-col gap-2" data-testid="quick-check">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || running || ctx.running}
          onClick={run}
        >
          {busy || running ? "Running…" : "Run quick check"}
        </Button>
        {quickCheck.status ? (
          <Badge
            variant={
              quickCheck.status === "passed" ? "ci-passing" : "ci-failing"
            }
          >
            {WORD[quickCheck.status]}
          </Badge>
        ) : null}
        {quickCheck.status ? (
          <span className="text-xs text-muted">
            {(quickCheck.durationMs / 1000).toFixed(1)} s
          </span>
        ) : null}
        {quickCheck.outOfDate ? (
          <span className="text-xs font-bold text-ink">
            Out of date: the worktree changed since
          </span>
        ) : null}
      </div>
      {quickCheck.status && quickCheck.status !== "passed" ? (
        <p className="m-0 text-xs text-muted">
          A failing check does not stop you from committing.
        </p>
      ) : null}
      {quickCheck.status && quickCheck.outputTail ? (
        <details>
          <summary className="cursor-pointer text-xs text-ink-2">
            Output
          </summary>
          <pre
            tabIndex={0}
            className="m-0 mt-1 max-h-64 max-w-full overflow-auto rounded-control bw-hair border-rule bg-paper-2 p-2 font-mono text-xs whitespace-pre-wrap"
          >
            {quickCheck.outputTail}
          </pre>
        </details>
      ) : null}
      {error ? <StatusNote kind="error">{error}</StatusNote> : null}
    </div>
  );
}
