import type { PrRef } from "@/lib/pr/address";
import { anchorsFromFiles, type Anchors } from "@/lib/ai/anchor";
import type { PrTarget } from "@/lib/ai/types";
import {
  fetchPrFiles,
  fetchReviewTarget,
  getConfiguredClient,
  GithubError,
} from "@/server/github";
import { mapRestFile } from "@/server/github/map";

// The pull request as GitHub shows it NOW, for the actions that must not trust a stored copy: the head
// and the positions a comment may take (specs/007-ai-review-line-comments/research.md R5, R22). One
// target read and one files read; nothing is cached, so it works for a PR outside the inbox too.

export type Live =
  | { kind: "ended"; state: "merged" | "closed" }
  | {
      kind: "open";
      nodeId: string;
      target: PrTarget;
      viewerLogin: string;
      /** I wrote this pull request: it has a self-review only, no review to send. */
      mine: boolean;
      anchors: Anchors;
    };

export async function readLive(ref: PrRef): Promise<Live> {
  const client = getConfiguredClient();
  if (!client) throw new GithubError("token_rejected");
  const target = await fetchReviewTarget(client, ref);
  if (target.kind === "ended") return target;
  const { files } = await fetchPrFiles(client, ref);
  return {
    kind: "open",
    nodeId: target.nodeId,
    target: target.target,
    viewerLogin: target.viewerLogin,
    mine: target.authorLogin.toLowerCase() === target.viewerLogin.toLowerCase(),
    anchors: anchorsFromFiles(
      files.map((file) => {
        const mapped = mapRestFile(file);
        return {
          path: mapped.path,
          previousPath: mapped.previousPath,
          changeType: mapped.changeType,
          patch: mapped.diff.kind === "text" ? mapped.diff.patch : null,
        };
      }),
    ),
  };
}
