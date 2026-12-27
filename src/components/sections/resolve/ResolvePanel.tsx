"use client";

import { useId, useState } from "react";
import Link from "next/link";
import {
  cancelResolveRun,
  openInVsCode,
  startResolveRun,
} from "@/app/pr/resolve-actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { STAGE_LABELS } from "@/lib/resolve/schema";
import { MAX_INSTRUCTION } from "@/lib/review/limits";
import { StatusNote } from "../setup/StatusNote";
import { ResolveDock } from "./ResolveDock";
import { useResolve } from "./ResolveProvider";

// The Resolve with AI card of my own PR (feature 009, spec FR-001 to FR-003): the comments I ticked, the
// model, the rule sets, an optional instruction and one button. It sits under the run panel of feature 007
// (whose Self-review button stays where it was). A run only reads files and proposes; nothing here changes a
// file, git or GitHub. The dock below it carries the rest of the flow.
export function ResolvePanel() {
  const ctx = useResolve();
  const id = useId();
  // The person's own choices; until they choose, the defaults of the panel apply.
  const [chosenModel, setChosenModel] = useState<string | null>(null);
  const [chosenRules, setChosenRules] = useState<Set<number> | null>(null);
  const [instruction, setInstruction] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [opening, setOpening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const panel = ctx?.panel ?? null;
  const ready = ctx?.phase === "ready" && panel !== null;

  const model =
    panel && panel.models.some((m) => m.id === chosenModel)
      ? (chosenModel as string)
      : (panel?.defaultModel ?? panel?.models[0]?.id ?? "");
  const ticked =
    chosenRules ??
    new Set(panel?.ruleSets.filter((s) => s.ticked).map((s) => s.id) ?? []);

  if (!ctx || ctx.phase === "failed" || !panel) {
    // While it loads the card keeps the height it will have, so the tabs and the diff below do not jump (CLS).
    return ctx?.phase === "loading" ? (
      <section
        aria-label="Resolve with AI"
        data-state="loading"
        className="min-h-72 rounded-card bw-hair border-rule bg-paper p-3 shadow-soft"
      >
        <p className="m-0 text-sm text-muted" role="status">
          Checking what Resolve with AI needs…
        </p>
      </section>
    ) : null;
  }
  if (!panel.mine) return null;

  const count = ctx.selected.size;
  // Only findings ticked: it is Fix with AI, the same run with another name (spec User Story 5).
  const onlyFindings =
    count > 0 && [...ctx.selected].every((ref) => ref.startsWith("finding:"));
  const label = onlyFindings ? "Fix with AI" : "Resolve with AI";
  const reason: string | null = panel.fork
    ? "This pull request comes from a fork, so a fix cannot be pushed to it (not supported yet). You can still read and reply by hand."
    : !panel.preflight.ok
      ? panel.preflight.message
      : panel.worktree === "changed"
        ? "The worktree has changes that are not pushed. Push or discard them first."
        : null;
  const canRun =
    ready &&
    reason === null &&
    model !== "" &&
    count >= 1 &&
    count <= ctx.limit &&
    !ctx.running &&
    !starting;

  const start = async () => {
    setError(null);
    setStarting(true);
    const result = await startResolveRun({
      owner: ctx.pr.owner,
      repo: ctx.pr.repo,
      number: ctx.pr.number,
      targets: [...ctx.selected],
      model,
      ruleSetIds: [...ticked],
      instruction: instruction.trim() === "" ? undefined : instruction,
    });
    setStarting(false);
    if (!result.ok) return setError(result.message);
    ctx.startPolling(result.runId);
  };

  // Opens the PR's worktree (made first if there is none) in VS Code; my own checkout is never opened.
  const editor = async () => {
    setError(null);
    setNote(null);
    setOpening(true);
    const result = await openInVsCode({
      owner: ctx.pr.owner,
      repo: ctx.pr.repo,
      number: ctx.pr.number,
    });
    setOpening(false);
    if (!result.ok) return setError(result.message);
    setNote(
      "Opened the worktree in VS Code. Changes you make there show up in the diff below.",
    );
  };

  const cancel = async () => {
    if (ctx.runId === null) return;
    setCancelling(true);
    await cancelResolveRun({ runId: ctx.runId });
    setCancelling(false);
  };

  const status = ctx.runStatus;
  const last = panel.lastRun;

  return (
    <>
      <section
        aria-labelledby={`${id}-title`}
        data-testid="resolve-panel"
        className="flex flex-col gap-3 rounded-card bw-hair border-rule bg-paper p-3 shadow-soft"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id={`${id}-title`} className="m-0 text-base font-bold">
            Resolve with AI
          </h2>
          <p className="m-0 text-sm text-muted">
            Tick the comments to handle, then ask. Nothing is changed until you
            approve it.
          </p>
        </div>

        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <div className="flex min-w-48 flex-col gap-1">
            <Label htmlFor={`${id}-model`}>Model</Label>
            <Select
              id={`${id}-model`}
              value={model}
              disabled={ctx.running || panel.models.length === 0}
              onChange={(event) => setChosenModel(event.target.value)}
            >
              {panel.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.usage ? ` (${m.usage})` : ""}
                </option>
              ))}
            </Select>
          </div>
          {panel.ruleSets.length > 0 ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
              <legend className="p-0 text-sm font-medium text-ink">
                Rule sets
              </legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {panel.ruleSets.map((set) => (
                  <label
                    key={set.id}
                    className="flex items-center gap-2 text-sm text-ink"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-accent"
                      checked={ticked.has(set.id)}
                      disabled={ctx.running}
                      onChange={() => {
                        const next = new Set(ticked);
                        if (next.has(set.id)) next.delete(set.id);
                        else next.add(set.id);
                        setChosenRules(next);
                      }}
                    />
                    {set.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
        </div>

        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="flex min-w-56 grow basis-72 flex-col gap-1">
            <Label htmlFor={`${id}-instruction`}>Instruction (optional)</Label>
            <Textarea
              id={`${id}-instruction`}
              value={instruction}
              maxLength={MAX_INSTRUCTION}
              disabled={ctx.running}
              rows={1}
              className="h-11 min-h-11! resize-none [field-sizing:fixed] lg:focus:h-28"
              placeholder="For example: keep the public API unchanged"
              onChange={(event) => setInstruction(event.target.value)}
            />
          </div>
          <div className="flex flex-col items-start gap-1">
            <p className="m-0 text-sm text-ink" data-testid="resolve-count">
              {count} of {ctx.limit} comment{count === 1 ? "" : "s"} ticked
            </p>
            <Button
              type="button"
              disabled={!canRun}
              data-testid="resolve-start"
              onClick={start}
            >
              {starting ? "Starting…" : label}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={opening || ctx.running}
              data-testid="resolve-editor"
              onClick={editor}
            >
              {opening ? "Opening…" : "Open in VS Code"}
            </Button>
          </div>
        </div>

        {reason ? (
          <StatusNote kind="info">
            {reason}{" "}
            {!panel.preflight.ok ? (
              <Link
                className="text-accent underline hover:text-ink"
                href={panel.preflight.link}
              >
                Open Setup
              </Link>
            ) : null}
          </StatusNote>
        ) : count === 0 && !ctx.running ? (
          <p className="m-0 text-xs text-muted">
            Tick a comment in the side panel or on its box first.
          </p>
        ) : null}
        {panel.noRules && panel.ruleSets.length === 0 ? (
          <p className="m-0 text-xs text-muted">
            No rule sets apply here: the AI uses general good practice.
          </p>
        ) : null}
        {error ? <StatusNote kind="error">{error}</StatusNote> : null}
        {note ? <StatusNote kind="info">{note}</StatusNote> : null}

        {ctx.running ? (
          <div className="flex flex-col gap-2" data-testid="resolve-progress">
            <p className="m-0 text-sm text-ink" role="status">
              {STAGE_LABELS[status?.stage ?? "worktree"]}…
            </p>
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cancelling}
                onClick={cancel}
              >
                {cancelling ? "Cancelling…" : "Cancel"}
              </Button>
            </div>
          </div>
        ) : last ? (
          <div className="flex flex-col gap-1" data-testid="resolve-result">
            {last.status === "done" ? (
              <p className="m-0 text-sm text-ink" role="status">
                {last.keptCount} proposal{last.keptCount === 1 ? "" : "s"} ready
                {last.failedCount > 0
                  ? `, ${last.failedCount} without one`
                  : ""}
                .
              </p>
            ) : last.failure ? (
              <StatusNote kind="error">
                {last.failure.message} {last.failure.next}
              </StatusNote>
            ) : null}
            {last.failed.length > 0 ? (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-muted">
                {last.failed.map((f) => (
                  <li key={f.ref}>
                    {f.ref.replace(/^[a-z]+:/, "").slice(0, 14)}…: {f.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>
      <ResolveDock />
    </>
  );
}
