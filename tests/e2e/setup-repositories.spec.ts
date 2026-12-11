import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "./helpers/hydrated";
import { fixtureLog, resetStack } from "./helpers/stack";

// The Repositories section (specs/003-github-connection-inbox, User Story 2). These tests change
// the stored settings, so they run one at a time after the read-only tests and start from a
// re-seeded database.

const inboxRows = (page: Page) =>
  page.getByRole("list", { name: "Pull requests" }).getByRole("listitem");

const ownerSwitch = (page: Page, owner: string) =>
  page.getByRole("switch", {
    name: `${owner}, all repositories shown in inbox`,
  });

const repoSwitch = (page: Page, full: string) =>
  page.getByRole("switch", { name: `${full} shown in inbox` });

test.beforeEach(async () => {
  await resetStack();
});

// Leave the seeded state behind for the tests that run after this file.
test.afterAll(async () => {
  await resetStack();
});

test("lists owners collapsed and opens one to show its repositories @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await expect(
    page.getByRole("heading", { level: 1, name: "Repositories" }),
  ).toBeVisible();
  await expect(ownerSwitch(page, "lumen-works")).toBeChecked();
  await expect(repoSwitch(page, "lumen-works/billing-api")).toHaveCount(0);

  await page.getByRole("button", { name: "lumen-works" }).click();
  await expect(repoSwitch(page, "lumen-works/billing-api")).toBeChecked();
  await expect(page.getByText("Private").first()).toBeVisible();
});

test("hiding a repository removes it from the inbox without fetching @stateful", async ({
  page,
}) => {
  await page.goto("/");
  const before = await inboxRows(page).count();
  const fetches = (await fixtureLog()).length;

  await page.goto("/setup/repositories");
  await page.getByRole("button", { name: "lumen-works" }).click();
  await repoSwitch(page, "lumen-works/billing-api").click();
  await expect(repoSwitch(page, "lumen-works/billing-api")).not.toBeChecked();

  await page.goto("/");
  await expect.poll(() => inboxRows(page).count()).toBeLessThan(before);
  expect((await fixtureLog()).length).toBe(fetches);
});

test("hiding an owner covers all its repositories, and a repository can be shown again @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await ownerSwitch(page, "harbor-co").click();
  await expect(ownerSwitch(page, "harbor-co")).not.toBeChecked();

  await page.getByRole("button", { name: "harbor-co" }).click();
  await expect(repoSwitch(page, "harbor-co/atlas")).not.toBeChecked();
  await repoSwitch(page, "harbor-co/atlas").click();
  await expect(repoSwitch(page, "harbor-co/atlas")).toBeChecked();
  await expect(repoSwitch(page, "harbor-co/ingest-pipeline")).not.toBeChecked();
});

test("Only selected shows nothing until something is selected @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await page.getByRole("radio", { name: /Only selected/ }).click();
  await expect(
    page.getByRole("radio", { name: /Only selected/ }),
  ).toBeChecked();

  await page.goto("/");
  await expect(inboxRows(page)).toHaveCount(0);

  await page.goto("/setup/repositories");
  await ownerSwitch(page, "orchard-labs").click();
  await expect(ownerSwitch(page, "orchard-labs")).toBeChecked();

  await page.goto("/");
  await expect.poll(() => inboxRows(page).count()).toBeGreaterThan(0);
});

test("settings persist, and both rule lists survive a mode switch @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await page.getByRole("button", { name: "harbor-co" }).click();
  await repoSwitch(page, "harbor-co/atlas").click();
  await expect(repoSwitch(page, "harbor-co/atlas")).not.toBeChecked();

  await page.getByRole("radio", { name: /Only selected/ }).click();
  await expect(
    page.getByRole("radio", { name: /Only selected/ }),
  ).toBeChecked();
  await page.getByRole("radio", { name: /All, except hidden/ }).click();
  await expect(
    page.getByRole("radio", { name: /All, except hidden/ }),
  ).toBeChecked();

  await page.reload();
  await page.getByRole("button", { name: "harbor-co" }).click();
  await expect(repoSwitch(page, "harbor-co/atlas")).not.toBeChecked();
});

test("Keep reviewed off removes the rows that only have new changes @stateful", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Awaiting my review" }).click();
  const marked = page.getByText("New changes since my review");
  await expect.poll(() => marked.count()).toBeGreaterThan(0);
  const before = await inboxRows(page).count();

  await page.goto("/setup/repositories");
  const keep = page.getByRole("switch", {
    name: "Keep reviewed PRs with new changes",
  });
  await keep.click();
  await expect(keep).not.toBeChecked();

  await page.goto("/");
  await page.getByRole("tab", { name: "Awaiting my review" }).click();
  await expect.poll(() => inboxRows(page).count()).toBeLessThan(before);
  await expect(marked).toHaveCount(0);

  await page.goto("/setup/repositories");
  await expect(keep).not.toBeChecked();
});

test("search narrows the list and a repository can be added by name @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await page.getByLabel("Search repositories").fill("billing");
  await expect(page.getByRole("button", { name: "lumen-works" })).toBeVisible();
  await expect(page.getByRole("button", { name: "harbor-co" })).toHaveCount(0);
  await expect(repoSwitch(page, "lumen-works/billing-api")).toBeVisible();

  await page.getByLabel("Search repositories").fill("");
  await page.getByLabel("Hide by name").fill("acme/legacy");
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(page.getByText("acme/legacy is now hidden.")).toBeVisible();
  await expect(page.getByText("acme/legacy (hidden)")).toBeVisible();

  await page.getByLabel("Hide by name").fill("not a repo");
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Repositories" }).getByRole("alert"),
  ).toContainText("owner");
});

// The stack runs on this machine, so a real temporary folder with fake clones is enough.
async function makeFolder() {
  const root = await mkdtemp(join(tmpdir(), "sanctum-e2e-"));
  const web = join(root, "billing-api");
  await mkdir(join(web, ".git"), { recursive: true });
  await writeFile(
    join(web, ".git", "config"),
    '[remote "origin"]\n\turl = https://github.com/lumen-works/billing-api.git\n',
  );
  return root;
}

test("the repos folder check splits found clones from ones that would be cloned @stateful", async ({
  page,
}) => {
  const root = await makeFolder();
  try {
    await page.goto("/setup/repositories");
    await page.getByLabel("Repos folder").fill(root);
    await page.getByRole("button", { name: "Check folder" }).click();
    await expect(page.getByText("Folder exists")).toBeVisible();
    await expect(page.getByText("Writable", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        /^Clone found at .*billing-api \(lumen-works\/billing-api\)$/,
      ),
    ).toBeVisible();
    await expect(
      page.getByText("Would be cloned on first use: harbor-co/atlas"),
    ).toBeVisible();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Save keeps the folder, and a path that is not valid keeps the old one @stateful", async ({
  page,
}) => {
  const root = await makeFolder();
  try {
    await page.goto("/setup/repositories");
    await page.getByLabel("Repos folder").fill(root);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Repos folder")).toHaveValue(root);

    await page.getByLabel("Repos folder").fill("relative\\path");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(
      page.getByRole("region", { name: "Repositories" }).getByRole("alert"),
    ).toContainText("full path");

    await page.getByLabel("Repos folder").fill(join(root, "missing"));
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Not found")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Repositories" }).getByRole("alert"),
    ).toContainText("Not saved");

    await page.reload();
    await expect(page.getByLabel("Repos folder")).toHaveValue(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
