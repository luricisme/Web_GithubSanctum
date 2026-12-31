import { expect, test, type Page } from "./helpers/hydrated";
import {
  clearFixtureDesktop,
  fixtureAction,
  resetStack,
  setFixtureDesktop,
  setFixtureMode,
} from "./helpers/stack";

// Changing the keys in Setup, Connections (feature 014, user story 3) with the simulated desktop bridge.

const GITHUB = { github: { token: "fixture-key-before" } };
const JIRA = {
  jira: {
    baseUrl: "https://jira.example.invalid",
    email: "key-owner@example.invalid",
    apiToken: "fixture-key-jira",
  },
};
const ZEPHYR = {
  zephyr: {
    baseUrl: "https://zephyr.example.invalid/connect",
    accessKey: "fixture-key-access",
    secretKey: "fixture-key-secret",
  },
};
const NEW_TOKEN = "fixture-key-after";
const SECRETS = [
  GITHUB.github.token,
  NEW_TOKEN,
  JIRA.jira.email,
  JIRA.jira.apiToken,
  ZEPHYR.zephyr.accessKey,
  ZEPHYR.zephyr.secretKey,
];

let bodies: Promise<string>[] = [];

test.beforeEach(async ({ page }) => {
  await resetStack();
  setFixtureDesktop(GITHUB);
  bodies = [];
  page.on("response", (response) =>
    bodies.push(response.text().catch(() => "")),
  );
});
test.afterEach(async () => {
  clearFixtureDesktop();
  // SC-004: no page, action answer or script the window received holds any part of a key.
  const text = (await Promise.all(bodies)).join("\n");
  expect(text).toContain("GithubSanctum");
  for (const secret of SECRETS) expect(text).not.toContain(secret);
});
test.afterAll(async () => {
  await resetStack();
});

const row = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function replaceGithub(page: Page) {
  await button(page, "Replace the GitHub key").click();
  await page.getByLabel("GitHub token").fill(NEW_TOKEN);
  await button(page, "Save GitHub").click();
}

test("a saved key shows what it connects to and nothing of itself @stateful", async ({
  page,
}) => {
  setFixtureDesktop({ ...GITHUB, ...JIRA, ...ZEPHYR });
  await page.goto("/setup/connections");
  await expect(row(page, "GitHub")).toContainText("Connected as alex-rivera");
  await expect(row(page, "GitHub")).toContainText("A GitHub key is saved.");
  await expect(row(page, "Jira")).toContainText("Connected as Test Reviewer");
  await expect(row(page, "Zephyr")).toContainText(
    "Saved. These values have not been tested with Zephyr.",
  );
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(row(page, "Data folder")).toContainText("GithubSanctum\\data");
  await button(page, "Open folder").click();
  await expect(button(page, "Open folder")).toBeEnabled();
  await expect(row(page, "Data folder").getByRole("alert")).toHaveCount(0);
});

test("a replaced key is in use without a restart @stateful", async ({
  page,
}) => {
  await page.goto("/setup/connections");
  await replaceGithub(page);
  const status = row(page, "GitHub").getByRole("status");
  await expect(status).toHaveText("Connected as alex-rivera.");
  await expect(status.locator("..")).toBeFocused();
  await expect(page.getByLabel("GitHub token")).toHaveCount(0);
});

const REFUSED: [Parameters<typeof setFixtureMode>[0], string][] = [
  [
    "unauthorized",
    "GitHub did not accept this token. Nothing was saved. The key you had is still in use.",
  ],
  [
    "server_error",
    "GitHub could not be reached. Check your network, then try again. Nothing was saved. The key you had is still in use.",
  ],
];
for (const [mode, sentence] of REFUSED) {
  test(`a replacement that fails keeps the old key: ${mode} @stateful`, async ({
    page,
  }) => {
    await page.goto("/setup/connections");
    await setFixtureMode(mode);
    await replaceGithub(page);
    await expect(row(page, "GitHub").getByRole("alert")).toHaveText(sentence);
    await setFixtureMode("ok");
    await page.reload();
    await expect(row(page, "GitHub")).toContainText("Connected as alex-rivera");
  });
}

test("a removed key is gone after a confirmation, and my work stays @stateful", async ({
  page,
}) => {
  await fixtureAction({ name: "seedReviewSetup" });
  await fixtureAction({ name: "seedReviewDraft" });
  const myWork = async () => {
    const texts: string[] = [];
    for (const path of [
      "/setup/rule-sets",
      "/setup/schedule",
      "/setup/repositories",
      "/setup/defaults",
    ]) {
      await page.goto(path);
      texts.push(await page.getByRole("main").innerText());
    }
    await page.goto("/pr/lumen-works/web-app/1207");
    const drafts = page.locator("article[data-comment-id]");
    await expect(drafts).not.toHaveCount(0);
    return [...texts, ...(await drafts.allTextContents())];
  };
  const before = await myWork();

  await page.goto("/setup/connections");
  const remove = button(page, "Remove the GitHub key");
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Remove the GitHub key?" });
  await expect(dialog).toContainText("cannot fetch pull requests");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await expect(row(page, "GitHub")).toContainText("A GitHub key is saved.");

  await remove.click();
  await dialog.getByRole("button", { name: "Remove GitHub" }).click();
  const status = row(page, "GitHub").getByRole("status");
  await expect(status).toHaveText("The GitHub key was removed.");
  await expect(status.locator("..")).toBeFocused();
  await expect(row(page, "GitHub")).toContainText("Not connected");
  await expect(page.getByLabel("GitHub token")).toBeVisible();
  await page.reload();
  await expect(row(page, "GitHub")).toContainText("Not connected");

  setFixtureDesktop(GITHUB); // the pull request is read from GitHub again
  expect(await myWork()).toEqual(before);
});

test("Zephyr waits for Jira, and outlives it unused @stateful", async ({
  page,
}) => {
  await page.goto("/setup/connections");
  const zephyr = row(page, "Zephyr");
  await expect(zephyr).toContainText("Save Jira first.");
  await expect(zephyr.getByRole("textbox")).toHaveCount(0);

  const jira = row(page, "Jira");
  await expect(jira).toContainText("Not connected");
  await jira.getByLabel("Jira address").fill(JIRA.jira.baseUrl);
  await jira.getByLabel("Jira email").fill(JIRA.jira.email);
  await jira.getByLabel("Jira API token").fill(JIRA.jira.apiToken);
  await button(page, "Save Jira").click();
  await expect(jira).toContainText("Connected as Test Reviewer.");

  await zephyr.getByLabel("Zephyr address").fill(ZEPHYR.zephyr.baseUrl);
  await zephyr.getByLabel("Zephyr access key").fill(ZEPHYR.zephyr.accessKey);
  await zephyr.getByLabel("Zephyr secret key").fill(ZEPHYR.zephyr.secretKey);
  await button(page, "Save Zephyr").click();
  await expect(zephyr).toContainText("have not been tested with Zephyr");

  await button(page, "Remove the Jira key").click();
  await expect(page.getByRole("dialog")).toContainText("kept but not used");
  await button(page, "Remove Jira").click();
  await expect(jira).toContainText("Not connected");
  await expect(zephyr).toContainText("Not in use");
  await button(page, "Remove the Zephyr key").click();
  await button(page, "Remove Zephyr").click();
  await expect(zephyr).toContainText("Not connected");
});

test("no page sends me to a file or a command of a checkout (FR-022) @stateful", async ({
  page,
}) => {
  const paths = [
    "/welcome",
    "/",
    "/?state=empty-unconnected",
    "/?state=failed",
    "/?state=service-down",
    "/setup/connections",
    "/setup/schedule",
    "/setup/repositories",
    "/setup/rule-sets",
    "/setup/models",
    "/setup/defaults",
  ];
  for (const keys of [{}, { ...GITHUB, ...JIRA, ...ZEPHYR }]) {
    setFixtureDesktop(keys);
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("[data-connection-pending]")).toHaveCount(0);
      expect(await page.locator("body").innerText(), path).not.toMatch(
        /\.env\b|podman|\bnpm (run|install)\b|restart the app/i,
      );
    }
  }
});
