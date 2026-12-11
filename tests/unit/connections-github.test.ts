import { describe, expect, it } from "vitest";
import {
  deriveGithubStatus,
  extraScopesLine,
  githubText,
  type GithubCheck,
} from "@/lib/connections/github-status";

const viewer = (
  scopes: string[],
  tokenKind: "classic" | "fine_grained" = "classic",
) =>
  ({
    ok: true,
    viewer: { login: "octo-dev", scopes, tokenKind },
  }) satisfies GithubCheck;

const derive = (
  check: GithubCheck | undefined,
  sso: string[] = [],
  hasToken = true,
) => deriveGithubStatus({ hasToken, check, ssoOrganizations: sso });

describe("GitHub status", () => {
  it("is connected with exactly the scopes the app needs", () => {
    const status = derive(viewer(["repo", "read:org"]));
    expect(status).toEqual({
      kind: "connected",
      login: "octo-dev",
      extraScopes: [],
    });
    expect(githubText(status).word).toBe("Connected as octo-dev");
    expect(extraScopesLine(status)).toBeNull();
  });

  it("flags extra scopes as more access than needed", () => {
    const status = derive(viewer(["repo", "read:org", "gist", "workflow"]));
    expect(status).toMatchObject({
      kind: "connected",
      extraScopes: ["gist", "workflow"],
    });
    expect(extraScopesLine(status)).toBe(
      "Your token also has: gist, workflow. The app needs only repo and read:org.",
    );
  });

  it("names the missing scopes", () => {
    const status = derive(viewer(["repo"]));
    expect(status).toEqual({ kind: "missing_scope", missing: ["read:org"] });
    expect(githubText(status).word).toBe("Missing scope: read:org");
  });

  it("says a fine-grained token is not supported", () => {
    const status = derive(viewer([], "fine_grained"));
    expect(githubText(status).word).toBe("Fine-grained token (not supported)");
  });

  it("names the organisations that need authorisation, only once the scopes are right", () => {
    expect(
      githubText(derive(viewer(["repo", "read:org"]), ["acme", "globex"])).word,
    ).toBe("Organisations need authorisation: acme, globex");
    expect(derive(viewer(["repo"]), ["acme"]).kind).toBe("missing_scope");
  });

  it("maps failures to the closed statuses", () => {
    expect(derive(undefined, [], false).kind).toBe("not_connected");
    expect(derive({ ok: false, code: "token_rejected" }).kind).toBe(
      "token_rejected",
    );
    expect(derive({ ok: false, code: "network" }).kind).toBe("unreachable");
    expect(derive({ ok: false, code: "github_unavailable" }).kind).toBe(
      "unreachable",
    );
    const limited = derive({
      ok: false,
      code: "rate_limited",
      retryAtLabel: "11 Dec 2026, 14:30",
    });
    expect(githubText(limited).word).toBe(
      "Rate limited until 11 Dec 2026, 14:30",
    );
  });

  it("gives every status a fix except a healthy connection, and never a token-shaped string", () => {
    const all = [
      derive(viewer(["repo", "read:org"])),
      derive(undefined, [], false),
      derive({ ok: false, code: "token_rejected" }),
      derive(viewer(["repo"])),
      derive(viewer([], "fine_grained")),
      derive(viewer(["repo", "read:org"]), ["acme"]),
      derive({ ok: false, code: "rate_limited" }),
      derive({ ok: false, code: "network" }),
    ];
    for (const status of all) {
      const text = githubText(status);
      expect(text.fix === null).toBe(status.kind === "connected");
      expect(JSON.stringify(text)).not.toMatch(/ghp_|github_pat_|gho_/);
    }
  });
});
