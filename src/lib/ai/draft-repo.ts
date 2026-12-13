import { normaliseRemoteUrl } from "@/lib/ai/remote-url";

// Constitution XV (Test Data Isolation): live proofs use only the draft test repository named in
// docs/test-repository.md. These are the pure checks; the proof script runs them before any git or
// Copilot command (spec FR-033).

export type DraftRepo = { owner: string; repo: string; key: string };

export type Guard<T> = { ok: true; value: T } | { ok: false; message: string };

const DOC = "docs/test-repository.md";
const ROW =
  /^\|\s*Repository\s*\|\s*`?([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)`?\s*\|\s*$/im;

/** The repository named in the `Repository` row of docs/test-repository.md, or null. */
export function parseTestRepository(markdown: string): DraftRepo | null {
  const match = ROW.exec(markdown);
  if (!match) return null;
  const [, owner, repo] = match;
  return { owner, repo, key: `github.com/${owner}/${repo}`.toLowerCase() };
}

const refuse = (message: string): Guard<never> => ({ ok: false, message });

export function loadDraft(markdown: string | null): Guard<DraftRepo> {
  if (markdown === null)
    return refuse(
      `${DOC} is missing, so no live GitHub test may run (constitution XV). Create it with the draft test repository.`,
    );
  const draft = parseTestRepository(markdown);
  return draft
    ? { ok: true, value: draft }
    : refuse(
        `${DOC} has no usable "Repository" row (expected: | Repository | \`owner/repo\` |).`,
      );
}

/**
 * `candidate` is `owner/repo`, `owner/repo#<n>` or a clone URL in any spelling. It must be the draft
 * test repository; anything else is refused before anything runs.
 */
export function assertDraftRepository(
  candidate: string,
  markdown: string | null,
): Guard<DraftRepo> {
  const draft = loadDraft(markdown);
  if (!draft.ok) return draft;
  const text = candidate.trim();
  let key: string | null = null;
  const short = /^([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)(?:#\d+)?$/.exec(text);
  if (short) key = `github.com/${short[1]}/${short[2]}`.toLowerCase();
  else key = normaliseRemoteUrl(text);
  if (key === draft.value.key) return draft;
  return refuse(
    `Refused: "${text.slice(0, 80)}" is not the draft test repository (${draft.value.owner}/${draft.value.repo}, from ${DOC}). Live proofs may only use that repository (constitution XV).`,
  );
}
