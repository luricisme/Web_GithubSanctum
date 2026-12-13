import type { RowText } from "./github-status";

// The Git and Copilot CLI rows as closed statuses with fixed words (contracts/setup-page.md).

export type GitStatus =
  | "ready"
  | "ready_unverified"
  | "gh_not_signed_in"
  | "git_not_found"
  | "read_failed";

export type CopilotStatus =
  | { kind: "not_installed" }
  | {
      kind: "installed";
      version: string;
      login: string | null;
      /** The one executable runs start (feature 006); absent for the canned fixture check. */
      path?: string;
    }
  | { kind: "too_old"; version: string | null };

export function gitText(status: GitStatus): RowText {
  switch (status) {
    case "ready":
      return {
        word: "Ready",
        tone: "ok",
        detail:
          "Git is installed, signed in to GitHub, and could read a repository from your inbox.",
        fix: null,
      };
    case "ready_unverified":
      return {
        word: "Ready, read access not verified",
        tone: "ok",
        detail:
          "Git is installed and signed in. Read access is checked as soon as the inbox has a repository, and pushing is verified the first time it is used.",
        fix: null,
      };
    case "gh_not_signed_in":
      return {
        word: "gh not signed in",
        tone: "attention",
        detail:
          "Git has no GitHub sign-in to use, so it cannot read or push private repositories.",
        fix: "Run gh auth login in a terminal, choose HTTPS, then check again.",
      };
    case "git_not_found":
      return {
        word: "git not found",
        tone: "error",
        detail: "Git is not installed or is not on your PATH.",
        fix: "Install Git for Windows, then check again.",
      };
    case "read_failed":
      return {
        word: "Read access failed",
        tone: "error",
        detail:
          "Git could not read a repository from your inbox with your sign-in.",
        fix: "Run gh auth status in a terminal to see which account is signed in, and check that it can open the repository.",
      };
  }
}

/** Where Copilot CLI's installation steps live; a constant, never built from input. */
export const COPILOT_HELP_URL =
  "https://docs.github.com/en/copilot/how-tos/use-copilot-agents/use-copilot-cli";

export function copilotText(status: CopilotStatus): RowText {
  if (status.kind === "not_installed") {
    return {
      word: "Not installed",
      tone: "attention",
      detail: "The Copilot CLI was not found, so review help is not available.",
      fix: "Install it by following the Setup help link, then check again.",
    };
  }
  if (status.kind === "too_old") {
    return {
      word: status.version ? `Too old (${status.version})` : "Too old",
      tone: "attention",
      detail:
        "This Copilot CLI is older than the version the app was proven with, so AI runs are refused.",
      fix: "Run copilot update in a terminal, then check again.",
    };
  }
  const signIn = status.login
    ? `Signed in as ${status.login}.`
    : "Sign-in not verified. The app could not read which account the CLI uses; it will ask you to sign in the first time it is needed.";
  return {
    word: `Installed ${status.version}`,
    tone: "ok",
    detail: status.path ? `${signIn} Started from ${status.path}.` : signIn,
    fix: null,
  };
}
