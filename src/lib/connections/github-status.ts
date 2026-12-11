import type { ErrorCode } from "@/lib/inbox/messages";

// The GitHub row of the Connections section as a closed set of statuses (contracts/setup-page.md).
// Derived from data only; the token is never an input, so it can never be in the output.

export const REQUIRED_SCOPES = ["repo", "read:org"] as const;

export type GithubStatus =
  | {
      kind: "connected";
      login: string;
      /** Scopes the token has beyond what the app needs. */
      extraScopes: string[];
    }
  | { kind: "not_connected" }
  | { kind: "token_rejected" }
  | { kind: "missing_scope"; missing: string[] }
  | { kind: "fine_grained_token" }
  | { kind: "sso_required"; organisations: string[] }
  | { kind: "rate_limited"; retryAtLabel: string | null }
  | { kind: "unreachable" };

export type ViewerFacts = {
  login: string;
  scopes: string[];
  tokenKind: "classic" | "fine_grained";
};

export type GithubCheck =
  | { ok: true; viewer: ViewerFacts }
  | { ok: false; code: ErrorCode; retryAtLabel?: string | null };

export function deriveGithubStatus(input: {
  hasToken: boolean;
  check?: GithubCheck;
  /** Organisations the last fetch could not read because the token is not authorised there. */
  ssoOrganizations: string[];
}): GithubStatus {
  if (!input.hasToken || !input.check) return { kind: "not_connected" };
  const { check } = input;
  if (!check.ok) {
    switch (check.code) {
      case "token_rejected":
        return { kind: "token_rejected" };
      case "not_connected":
        return { kind: "not_connected" };
      case "rate_limited":
        return {
          kind: "rate_limited",
          retryAtLabel: check.retryAtLabel ?? null,
        };
      default:
        return { kind: "unreachable" };
    }
  }
  const { viewer } = check;
  if (viewer.tokenKind === "fine_grained")
    return { kind: "fine_grained_token" };
  const missing = REQUIRED_SCOPES.filter(
    (scope) => !viewer.scopes.includes(scope),
  );
  if (missing.length > 0) return { kind: "missing_scope", missing };
  if (input.ssoOrganizations.length > 0) {
    return { kind: "sso_required", organisations: input.ssoOrganizations };
  }
  const extraScopes = viewer.scopes.filter(
    (scope) => !(REQUIRED_SCOPES as readonly string[]).includes(scope),
  );
  return { kind: "connected", login: viewer.login, extraScopes };
}

export type Tone = "ok" | "attention" | "error";

export type RowText = {
  /** The status in words, never colour alone. */
  word: string;
  tone: Tone;
  /** One sentence of explanation. */
  detail: string;
  /** What to do, when the row is not ready. */
  fix: string | null;
};

const list = (names: string[]) => names.join(", ");

const NEW_TOKEN_FIX =
  "Create a classic token with only repo and read:org, replace it in .env, restart the app and check again.";

export function githubText(status: GithubStatus): RowText {
  switch (status.kind) {
    case "connected":
      return {
        word: `Connected as ${status.login}`,
        tone: "ok",
        detail:
          "GitHub accepted your token and it has the access the app needs.",
        fix: null,
      };
    case "not_connected":
      return {
        word: "Not connected",
        tone: "attention",
        detail: "No token was found, so nothing can be fetched yet.",
        fix: "Add a classic token as described below, then check again.",
      };
    case "token_rejected":
      return {
        word: "Token rejected",
        tone: "error",
        detail: "GitHub did not accept the token in your .env file.",
        fix: NEW_TOKEN_FIX,
      };
    case "missing_scope":
      return {
        word: `Missing scope: ${list(status.missing)}`,
        tone: "error",
        detail: "The token is missing a permission the app needs.",
        fix: NEW_TOKEN_FIX,
      };
    case "fine_grained_token":
      return {
        word: "Fine-grained token (not supported)",
        tone: "error",
        detail: "Fine-grained tokens cannot read everything the inbox needs.",
        fix: "Create a classic token with only repo and read:org instead.",
      };
    case "sso_required":
      return {
        word: `Organisations need authorisation: ${list(status.organisations)}`,
        tone: "attention",
        detail:
          "These organisations use single sign-on, so their pull requests are not included yet.",
        fix: "Open your token on GitHub, choose Configure SSO and authorise it for these organisations, then fetch again.",
      };
    case "rate_limited":
      return {
        word: status.retryAtLabel
          ? `Rate limited until ${status.retryAtLabel}`
          : "Rate limited",
        tone: "attention",
        detail: "GitHub's request limit is reached for now.",
        fix: "Wait a little and check again.",
      };
    case "unreachable":
      return {
        word: "GitHub unreachable",
        tone: "attention",
        detail: "The app could not reach GitHub.",
        fix: "Check your internet connection and check again.",
      };
  }
}

/** "Your token also has ..." when it has more access than needed; null otherwise. */
export function extraScopesLine(status: GithubStatus): string | null {
  if (status.kind !== "connected" || status.extraScopes.length === 0)
    return null;
  return `Your token also has: ${list(status.extraScopes)}. The app needs only repo and read:org.`;
}
