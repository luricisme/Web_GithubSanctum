import { expect, test, type Page } from "./helpers/hydrated";
import {
  clearFixtureTools,
  resetStack,
  setFixtureMode,
  setFixtureTools,
} from "./helpers/stack";

// The Connections section (specs/003-github-connection-inbox, User Story 5). Each GitHub status
// comes from a fixture server mode and each tool status from the canned tool table, so nothing real
// is run or contacted.

test.beforeEach(async () => {
  await resetStack();
  clearFixtureTools();
});

test.afterAll(async () => {
  await resetStack();
  clearFixtureTools();
});

const row = (page: Page, title: string) =>
  page.getByRole("region", { name: title, exact: true });

test("with everything in place all three rows are ready @stateful", async ({
  page,
}) => {
  await page.goto("/setup/connections");
  await expect(
    page.getByRole("heading", { level: 1, name: "Connections" }),
  ).toBeVisible();
  await expect(row(page, "GitHub")).toContainText("Connected as alex-rivera");
  await expect(row(page, "Git")).toContainText("Ready");
  await expect(row(page, "Git")).not.toContainText("not verified");
  await expect(row(page, "Copilot CLI")).toContainText("Installed 1.0.121");
  await expect(row(page, "Copilot CLI")).toContainText(
    "Signed in as alex-rivera",
  );
});

const GITHUB_CASES: [Parameters<typeof setFixtureMode>[0], RegExp][] = [
  ["unauthorized", /Token rejected/],
  ["missing_scope", /Missing scope: read:org/],
  ["rate_limited", /Rate limited until /],
  ["server_error", /GitHub unreachable/],
];

for (const [mode, text] of GITHUB_CASES) {
  test(`GitHub says ${mode} in words @stateful`, async ({ page }) => {
    await setFixtureMode(mode);
    await page.goto("/setup/connections");
    await expect(row(page, "GitHub")).toContainText(text);
  });
}

test("a token with extra scopes shows a separate line @stateful", async ({
  page,
}) => {
  await setFixtureMode("extra_scope");
  await page.goto("/setup/connections");
  await expect(row(page, "GitHub")).toContainText("Connected as alex-rivera");
  await expect(row(page, "GitHub")).toContainText(
    "Your token also has: gist, workflow. The app needs only repo and read:org.",
  );
});

test("organisations that need authorisation are named after a fetch @stateful", async ({
  page,
}) => {
  await setFixtureMode("sso_partial");
  await page.goto("/");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(async () => {
    await page.goto("/setup/connections");
    await expect(row(page, "GitHub")).toContainText(
      "Organisations need authorisation:",
      { timeout: 2_000 },
    );
  }).toPass({ timeout: 20_000 });
});

test("the token steps show where to put the token, and there is no field for it @stateful", async ({
  page,
}) => {
  await setFixtureMode("unauthorized");
  await page.goto("/setup/connections");
  const github = row(page, "GitHub");
  await expect(github.getByText("GITHUB_TOKEN=")).toBeVisible();
  await expect(github).toContainText(".env");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check again" })).toBeVisible();
});

test("missing tools are named, with a Setup help link @stateful", async ({
  page,
}) => {
  setFixtureTools({});
  await page.goto("/setup/connections");
  await expect(row(page, "Git")).toContainText("git not found");
  await expect(row(page, "Copilot CLI")).toContainText("Not installed");
  const help = row(page, "Copilot CLI").getByRole("link", {
    name: /Setup help/,
  });
  await expect(help).toHaveAttribute("href", /^https:\/\/docs\.github\.com\//);
});

test("failing tools say what failed and never claim a sign-in they could not read @stateful", async ({
  page,
}) => {
  setFixtureTools({
    "git --version": { stdout: "git version 2.50.0" },
    "git config --get-all credential.helper": { stdout: "manager" },
    "git ls-remote": { exitCode: 128 },
    "copilot --version": { stdout: "GitHub Copilot CLI 1.0.121." },
  });
  await page.goto("/setup/connections");
  await expect(row(page, "Git")).toContainText("Read access failed");
  await expect(row(page, "Copilot CLI")).toContainText("Installed 1.0.121");
  await expect(row(page, "Copilot CLI")).toContainText("Sign-in not verified");
  await expect(row(page, "Copilot CLI")).not.toContainText("Signed in as");

  setFixtureTools({
    "git --version": { stdout: "git version 2.50.0" },
    "git config --get-all credential.helper": { exitCode: 1 },
    "gh auth status": { exitCode: 1 },
  });
  await page.reload();
  await expect(row(page, "Git")).toContainText("gh not signed in");
});

test("no page or route contains the token, even after a failed run (SC-005) @stateful", async ({
  page,
}) => {
  await setFixtureMode("unauthorized");
  await page.goto("/");
  await page.locator("header").getByRole("button", { name: "Refresh" }).click();
  await expect(page.locator("[data-notice='out_of_date']")).toBeVisible({
    timeout: 20_000,
  });

  for (const path of [
    "/",
    "/setup/connections",
    "/setup/schedule",
    "/setup/repositories",
    "/api/fetch/status",
  ]) {
    const response = await page.request.get(path);
    expect(response.status(), path).toBe(200);
    const text = await response.text();
    expect(text, path).not.toContain("fixture-token");
    expect(text, path).not.toMatch(
      /ghp_[A-Za-z0-9]|github_pat_|gho_[A-Za-z0-9]/,
    );
  }
});
