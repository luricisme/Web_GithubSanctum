import { expect, test, type Page } from "./helpers/hydrated";
import {
  clearFixtureDesktop,
  resetStack,
  setFixtureDesktop,
  setFixtureMode,
} from "./helpers/stack";

// The first-start screen (feature 014, user story 2) with the simulated desktop bridge. That the app
// opens on it, and only once, is checked by tests/integration/first-start.test.ts and desktop:smoke.

const TOKEN = "fixture-key-github";
const JIRA_KEY = "fixture-key-jira";
const ZEPHYR_KEYS = ["fixture-key-access", "fixture-key-secret"];

let bodies: Promise<string>[] = [];

test.beforeEach(async ({ page }) => {
  await resetStack({ empty: true });
  setFixtureDesktop();
  bodies = [];
  page.on("response", (response) =>
    bodies.push(response.text().catch(() => "")),
  );
});
test.afterEach(async () => {
  const text = (await Promise.all(bodies)).join("\n");
  for (const key of [TOKEN, JIRA_KEY, ...ZEPHYR_KEYS])
    expect(text).not.toContain(key);
  expect(text).toContain("GithubSanctum"); // the bodies were really read
});
test.afterAll(async () => {
  clearFixtureDesktop();
  await resetStack();
});

const section = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

async function saveGithub(page: Page) {
  await page.getByLabel("GitHub token").fill(TOKEN);
  await page.getByRole("button", { name: "Save GitHub" }).click();
}

test("asks for GitHub, and for Jira and Zephyr as optional @stateful", async ({
  page,
}) => {
  await page.goto("/welcome");
  await expect(
    page.getByRole("heading", { level: 1, name: "Enter your keys" }),
  ).toBeVisible();
  await expect(page.locator("[aria-current]")).toHaveCount(0);
  await expect(section(page, "GitHub")).toContainText("Needed for the inbox");
  await expect(section(page, "Jira")).toContainText("Optional");
  await expect(section(page, "Zephyr")).toContainText("Optional, needs Jira");
  await expect(page.getByLabel("GitHub token")).toHaveAttribute(
    "type",
    "password",
  );
});

test("a valid GitHub key leads to a filled inbox without a restart @stateful", async ({
  page,
}) => {
  await page.goto("/welcome");
  await saveGithub(page);
  const github = section(page, "GitHub");
  await expect(github).toContainText("Connected as alex-rivera.");
  await expect(github.getByRole("status")).toBeVisible();
  await expect(page.getByLabel("GitHub token")).toHaveCount(0);

  await page.getByRole("button", { name: "Go to the inbox" }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page
      .getByRole("list", { name: "Pull requests" })
      .getByRole("listitem")
      .getByRole("link")
      .first(),
  ).toBeVisible({ timeout: 20_000 });
});

test("a key entered before the page is ready is saved and never in the address @stateful", async ({
  page,
}) => {
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  await page.route(/_next\/static\/.*\.js/, async (route) => {
    await new Promise((done) => setTimeout(done, 1_000));
    await route.continue();
  });
  await page.goto("/welcome", { waitUntil: "domcontentloaded" });
  await page.getByLabel("GitHub token").fill(TOKEN);
  await page.getByLabel("GitHub token").press("Enter");
  await page.getByRole("button", { name: "Save GitHub" }).click();
  await expect(section(page, "GitHub")).toContainText(
    "Connected as alex-rivera.",
  );
  expect(addresses.filter((url) => url.includes(TOKEN))).toEqual([]);
});

const REFUSED: [Parameters<typeof setFixtureMode>[0], string][] = [
  ["unauthorized", "GitHub did not accept this token. Nothing was saved."],
  [
    "missing_scope",
    "The token lacks read:org. Add them on GitHub, then save again. Nothing was saved.",
  ],
  [
    "server_error",
    "GitHub could not be reached. Check your network, then try again. Nothing was saved.",
  ],
];
for (const [mode, sentence] of REFUSED) {
  test(`a refused key is not saved and says why: ${mode} @stateful`, async ({
    page,
  }) => {
    await setFixtureMode(mode);
    await page.goto("/welcome");
    await saveGithub(page);
    await expect(section(page, "GitHub").getByRole("alert")).toHaveText(
      sentence,
    );
    await expect(page.getByLabel("GitHub token")).toHaveValue("");
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Skip for now" }),
    ).toBeVisible();
  });
}

test("skipping leads to an inbox that links to Connections @stateful", async ({
  page,
}) => {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("heading", { name: "Not connected to GitHub yet" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Go to Connections" }),
  ).toHaveAttribute("href", "/setup/connections");
});

test("Jira names its wrong field, then opens Zephyr @stateful", async ({
  page,
}) => {
  await page.goto("/welcome");
  const jira = section(page, "Jira");
  await jira.getByLabel("Jira address").fill("http://jira.example.invalid");
  await jira.getByLabel("Jira email").fill("reviewer@example.invalid");
  await jira.getByLabel("Jira API token").fill(JIRA_KEY);
  await jira.getByRole("button", { name: "Save Jira" }).click();
  const address = jira.getByLabel("Jira address");
  await expect(address).toBeFocused();
  await expect(address).toHaveAccessibleDescription(
    "The Jira address must start with https://.",
  );
  await expect(jira.getByLabel("Jira API token")).toHaveValue("");
  // What is not secret stays, so only the mistake has to be typed again.
  await expect(jira.getByLabel("Jira email")).toHaveValue(
    "reviewer@example.invalid",
  );

  await address.fill("https://jira.example.invalid");
  await jira.getByLabel("Jira API token").fill(JIRA_KEY);
  await jira.getByRole("button", { name: "Save Jira" }).click();
  await expect(jira).toContainText("Connected as Test Reviewer.");

  const zephyr = section(page, "Zephyr");
  await zephyr
    .getByLabel("Zephyr address")
    .fill("https://zephyr.example.invalid/connect");
  await zephyr.getByLabel("Zephyr access key").fill(ZEPHYR_KEYS[0]);
  await zephyr.getByLabel("Zephyr secret key").fill(ZEPHYR_KEYS[1]);
  await zephyr.getByRole("button", { name: "Save Zephyr" }).click();
  await expect(zephyr).toContainText(
    "Saved. These values have not been tested with Zephyr.",
  );
});

test("a saved key can be replaced, and a refusal keeps it @stateful", async ({
  page,
}) => {
  setFixtureDesktop({ github: { token: "fixture-key-before" } });
  await page.goto("/welcome");
  const replace = page.getByRole("button", { name: "Replace the GitHub key" });
  await replace.click();
  await expect(page.getByLabel("GitHub token")).toBeFocused();
  await expect(page.getByLabel("GitHub token")).toHaveValue("");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(replace).toBeFocused();

  await setFixtureMode("unauthorized");
  await replace.click();
  await saveGithub(page);
  await expect(section(page, "GitHub").getByRole("alert")).toHaveText(
    "GitHub did not accept this token. Nothing was saved. The key you had is still in use.",
  );
});

test("the web version has no first-start screen @stateful", async ({
  page,
}) => {
  clearFixtureDesktop();
  await page.goto("/welcome");
  await expect(page).toHaveURL("/");
});
