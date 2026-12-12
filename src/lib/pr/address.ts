// The address of one pull request page: /pr/<owner>/<repo>/<number>. Owner, repository and number
// come from the browser, so they are checked against GitHub's own patterns before anything uses
// them (spec FR-024, contracts/github-operations.md).

export type PrRef = { owner: string; repo: string; number: number };

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
// No sign, decimal point, exponent or leading zero.
const NUMBER = /^[1-9][0-9]{0,9}$/;
const MAX_NUMBER = 2_147_483_647;

export function parsePrAddress(input: {
  owner: string;
  repo: string;
  number: string;
}): PrRef | null {
  const { owner, repo } = input;
  if (!OWNER.test(owner)) return null;
  if (!REPO.test(repo) || repo === "." || repo === "..") return null;
  if (!NUMBER.test(input.number)) return null;
  const number = Number(input.number);
  if (number > MAX_NUMBER) return null;
  return { owner, repo, number };
}

/** The PR page address; `backQuery` is the inbox query string to come back to (not yet encoded). */
export function prHref(
  owner: string,
  repo: string,
  number: number,
  backQuery?: string,
): string {
  const path = `/pr/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}`;
  return backQuery ? `${path}?back=${encodeURIComponent(backQuery)}` : path;
}
