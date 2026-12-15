// A draft kept read-only after its pull request closed (spec FR-016), as the /drafts page shows it.
export type ClosedDraftView = {
  nodeId: string;
  owner: string;
  repo: string;
  number: number;
  closedAt: string;
  daysLeft: number;
  comments: {
    id: number;
    source: "ai" | "mine" | "github_pending";
    path: string;
    line: number;
    side: "LEFT" | "RIGHT";
    body: string;
    suggestion: string | null;
  }[];
};
