import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ServiceDownHelp } from "@/components/sections/setup/ServiceDownHelp";
import { githubText, type GithubStatus } from "@/lib/connections/github-status";
import { ERROR_CODES, nextStepFor, sentenceFor } from "@/lib/inbox/messages";
import { jiraText, zephyrText, type JiraStatusView } from "@/lib/issues/status";
import { loadInboxView } from "@/server/inbox/view";
import { installBridge, removeBridge } from "../../support/desktop-bridge";

// FR-022: the desktop app never sends the user to a file, a terminal or a command that only a
// checkout has. The pages themselves are read in tests/e2e/setup-keys.spec.ts.

const CHECKOUT_ONLY =
  /\.env\b|podman|\bnpm\b|terminal|restart the app|[A-Z]+_[A-Z_]+/i;

const GITHUB: GithubStatus[] = [
  { kind: "connected", login: "octo-dev", extraScopes: [] },
  { kind: "not_connected" },
  { kind: "token_rejected" },
  { kind: "missing_scope", missing: ["repo"] },
  { kind: "fine_grained_token" },
  { kind: "sso_required", organisations: ["acme"] },
  { kind: "rate_limited", retryAtLabel: null },
  { kind: "unreachable" },
];
const JIRA: JiraStatusView[] = [
  { kind: "not_configured", missing: ["JIRA_BASE_URL"] },
  { kind: "connected", displayName: "A", zephyr: "not_configured" },
  { kind: "rejected" },
  { kind: "unreachable" },
];

beforeEach(() => void installBridge());
afterEach(removeBridge);

describe("the desktop wording", () => {
  it("of the connection rows points to the form below", () => {
    const rows = [
      ...GITHUB.map((status) => githubText(status)),
      ...JIRA.map((status) => jiraText(status, true)),
      ...[true, false].flatMap((jira) =>
        [true, false].map((zephyr) => zephyrText({ jira, zephyr })),
      ),
    ];
    for (const { word, detail, fix } of rows)
      expect(`${word} ${detail} ${fix}`).not.toMatch(CHECKOUT_ONLY);
  });

  it("of the failure sentences names only places in the app", () => {
    for (const code of ERROR_CODES)
      expect(`${sentenceFor(code)} ${nextStepFor(code)}`).not.toMatch(
        CHECKOUT_ONLY,
      );
  });

  it("of a stopped database says to open the app again", async () => {
    const view = await loadInboxView("service-down");
    expect(view.failure?.text).toContain("Your data is kept.");
    expect(view.failure?.text).not.toMatch(CHECKOUT_ONLY);
    const help = renderToStaticMarkup(createElement(ServiceDownHelp));
    expect(help).toContain("open it again");
    expect(help).not.toMatch(CHECKOUT_ONLY);
  });
});

it("a checkout keeps its own steps", async () => {
  removeBridge();
  expect((await loadInboxView("service-down")).failure).toBeNull();
  expect(renderToStaticMarkup(createElement(ServiceDownHelp))).toContain(
    "npm run db:up",
  );
  expect(jiraText(JIRA[0]).detail).toContain(".env");
});
