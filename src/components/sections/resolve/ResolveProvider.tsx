"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { getResolvePanel, getResolveState } from "@/app/pr/resolve-actions";
import type {
  ResolvePanelData,
  ResolvePanelState,
} from "@/lib/resolve/actions";
import {
  MAX_TARGETS,
  POLL_MS,
  type ProposalView,
  type ResolveRunStatus,
} from "@/lib/resolve/schema";

// The client state of the resolve flow (feature 009): the panel data read once the page has settled, the
// comments I selected, the proposals by target and the polled status of a run. Proposals live here, not in the
// server-rendered boxes, so approving one never re-reads the PR. Nothing here talks to GitHub or git: the
// server actions do, and each returns the proposals it changed.

type Phase = "loading" | "ready" | "failed";

type Ctx = {
  /** The page is live, the PR is mine and it is not from a fork: the flow may be used. */
  active: boolean;
  /** The PR is mine (the flow's controls show a note on a fork instead of the buttons). */
  phase: Phase;
  failMessage: string | null;
  panel: ResolvePanelData | null;
  pr: { nodeId: string; owner: string; repo: string; number: number };
  selected: ReadonlySet<string>;
  limit: number;
  toggle: (ref: string) => void;
  clearSelection: () => void;
  proposalFor: (ref: string) => ProposalView | undefined;
  failureFor: (ref: string) => { reason: string; message: string } | undefined;
  /** Replaces what changes while I work (proposals, push, replies, quick check, worktree). */
  setState: (state: ResolvePanelState) => void;
  setProposals: (list: ProposalView[]) => void;
  patchProposal: (view: ProposalView) => void;
  reload: () => Promise<void>;
  runId: number | null;
  runStatus: ResolveRunStatus | null;
  startPolling: (runId: number) => void;
  running: boolean;
  announce: (message: string) => void;
  refreshPage: () => void;
};

const Context = createContext<Ctx | null>(null);

export function useResolve(): Ctx | null {
  return useContext(Context);
}

async function readStatus(id: number): Promise<ResolveRunStatus | null> {
  try {
    const response = await fetch(`/api/resolve/runs/${id}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as ResolveRunStatus;
  } catch {
    return null;
  }
}

export function ResolveProvider({
  pr,
  enabled,
  children,
}: {
  pr: Ctx["pr"];
  /** Live data of a PR I wrote; a stored copy cannot ask GitHub. */
  enabled: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(enabled ? "loading" : "failed");
  const [failMessage, setFailMessage] = useState<string | null>(null);
  const [panel, setPanel] = useState<ResolvePanelData | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [runId, setRunId] = useState<number | null>(null);
  const [runStatus, setRunStatus] = useState<ResolveRunStatus | null>(null);
  const [message, setMessage] = useState("");
  const alive = useRef(true);

  const { owner, repo, number } = pr;

  const merge = useCallback(
    (state: ResolvePanelState) =>
      setPanel((current) => (current ? { ...current, ...state } : current)),
    [],
  );

  const reload = useCallback(async () => {
    const result = await getResolveState({ owner, repo, number });
    if (!alive.current) return;
    if (result.ok) merge(result.state);
  }, [owner, repo, number, merge]);

  useEffect(() => {
    alive.current = true;
    if (!enabled) return;
    // Asked once the page has settled, so reading GitHub for the panel never competes with the first paint.
    const timer = setTimeout(
      () =>
        void getResolvePanel({ owner, repo, number }).then((result) => {
          if (!alive.current) return;
          if (!result.ok) {
            setFailMessage(result.message);
            setPhase("failed");
            return;
          }
          setPanel(result.panel);
          setPhase("ready");
          if (result.panel.runningRunId !== null)
            setRunId(result.panel.runningRunId);
        }),
      250,
    );
    return () => {
      alive.current = false;
      clearTimeout(timer);
    };
  }, [enabled, owner, repo, number]);

  // Poll the running run until it ends, then read the proposals it stored.
  useEffect(() => {
    if (runId === null) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const next = await readStatus(runId);
      if (!live) return;
      if (next) setRunStatus(next);
      if (next && next.status !== "running") {
        setRunId(null);
        setSelected(new Set());
        await reload();
        if (live)
          setMessage(
            next.status === "done"
              ? `${next.keptCount} proposal${next.keptCount === 1 ? "" : "s"} ready.`
              : "The run ended without proposals.",
          );
        return;
      }
      timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [runId, reload]);

  const value = useMemo<Ctx>(() => {
    const proposals = panel?.proposals ?? [];
    const byRef = new Map(proposals.map((p) => [p.ref, p]));
    const failed = new Map(
      (panel?.lastRun?.failed ?? runStatus?.failed ?? []).map((f) => [
        f.ref,
        { reason: f.reason, message: f.message },
      ]),
    );
    return {
      active: enabled && panel !== null && panel.mine && !panel.fork,
      phase,
      failMessage,
      panel,
      pr,
      selected,
      limit: MAX_TARGETS,
      toggle: (ref) =>
        setSelected((current) => {
          const next = new Set(current);
          if (next.has(ref)) next.delete(ref);
          else if (next.size < MAX_TARGETS) next.add(ref);
          return next;
        }),
      clearSelection: () => setSelected(new Set()),
      proposalFor: (ref) => byRef.get(ref),
      failureFor: (ref) => (byRef.has(ref) ? undefined : failed.get(ref)),
      setState: merge,
      setProposals: (list) =>
        setPanel((current) =>
          current ? { ...current, proposals: list } : current,
        ),
      patchProposal: (view) =>
        setPanel((current) =>
          current
            ? {
                ...current,
                proposals: current.proposals.map((p) =>
                  p.id === view.id ? view : p,
                ),
              }
            : current,
        ),
      reload,
      runId,
      runStatus,
      startPolling: (id) => {
        setRunStatus(null);
        setRunId(id);
      },
      running: runId !== null,
      announce: setMessage,
      refreshPage: () => router.refresh(),
    };
  }, [
    enabled,
    panel,
    phase,
    failMessage,
    pr,
    selected,
    runId,
    runStatus,
    merge,
    reload,
    router,
  ]);

  return (
    <Context.Provider value={value}>
      {children}
      <p className="sr-only" role="status" aria-live="polite">
        {message}
      </p>
    </Context.Provider>
  );
}
