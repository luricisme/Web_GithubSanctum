import { expect, test, type Page } from "./helpers/hydrated";

// The inbox keeps its query in its address, and the PR page's "Back to inbox" restores it
// (spec FR-001, contracts/pr-detail-data-and-states.md, "Inbox changes").

const rows = (page: Page) =>
  page.getByRole("list", { name: "Pull requests" }).getByRole("listitem");

const QUERY =
  "tab=review&repo=lumen-works%2Fweb-app&q=checkout&sort=oldest&drafts=hide";

async function expectQuery(page: Page) {
  await expect(
    page.getByRole("tab", { name: "Awaiting my review" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("combobox", { name: "Repository" })).toHaveValue(
    "lumen-works/web-app",
  );
  await expect(page.getByRole("searchbox", { name: /Search/ })).toHaveValue(
    "checkout",
  );
  await expect(page.getByRole("combobox", { name: "Sort" })).toHaveValue(
    "oldest",
  );
  await expect(page.getByRole("switch", { name: "Hide drafts" })).toBeChecked();
  await expect(rows(page)).toHaveCount(1);
}

async function setQuery(page: Page) {
  await page.getByRole("tab", { name: "Awaiting my review" }).click();
  await page
    .getByRole("combobox", { name: "Repository" })
    .selectOption("lumen-works/web-app");
  await page.getByRole("searchbox", { name: /Search/ }).fill("checkout");
  await page.getByRole("combobox", { name: "Sort" }).selectOption("oldest");
  await page.getByRole("switch", { name: "Hide drafts" }).click();
}

test("the inbox query is written into the address and read back from it", async ({
  page,
}) => {
  await page.goto("/");
  await setQuery(page);
  await expect
    .poll(() => new URL(page.url()).searchParams.toString())
    .toBe(new URLSearchParams(QUERY).toString());
  // Defaults are left out of the address.
  await page.getByRole("tab", { name: "My PRs" }).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("tab"))
    .toBeNull();

  await page.goto(`/?${QUERY}`);
  await expectQuery(page);
});

test("a state address keeps working next to the query", async ({ page }) => {
  await page.goto("/?state=failed&tab=review");
  await expect(page.locator("[data-inbox-state]")).toHaveAttribute(
    "data-inbox-state",
    "failed",
  );
  await expect(page).toHaveURL(/state=failed/);
});

test("Back to inbox and the browser's Back button show the same query", async ({
  page,
}) => {
  await page.goto("/");
  await setQuery(page);
  const open = rows(page)
    .first()
    .getByRole("link", { name: /^Open in app/ });
  await expect(open).toHaveAttribute(
    "href",
    `/pr/lumen-works/web-app/1207?back=${encodeURIComponent(
      new URLSearchParams(QUERY).toString(),
    )}`,
  );
  await open.click();
  await expect(page).toHaveURL(/\/pr\/lumen-works\/web-app\/1207\?back=/);

  await page.getByRole("link", { name: "Back to inbox" }).click();
  await expect(page).toHaveURL(
    new RegExp(
      `/\\?${new URLSearchParams(QUERY).toString().replace(/[?+]/g, "\\$&")}$`,
    ),
  );
  await expectQuery(page);

  await rows(page)
    .first()
    .getByRole("link", { name: /^Open in app/ })
    .click();
  await expect(page).toHaveURL(/\/pr\/lumen-works\/web-app\/1207/);
  await page.goBack();
  await expectQuery(page);
});

test("a back value with unknown keys or another address is ignored", async ({
  page,
}) => {
  await page.goto(
    "/pr/lumen-works/web-app/1207?back=tab%3Dreview%26evil%3D1%26state%3Dfailed",
  );
  const back = page.getByRole("link", { name: "Back to inbox" });
  await expect(back).toHaveAttribute("href", "/?tab=review");

  await page.goto(
    "/pr/lumen-works/web-app/1207?back=https%3A%2F%2Fevil.example%2F",
  );
  await expect(
    page.getByRole("link", { name: "Back to inbox" }),
  ).toHaveAttribute("href", "/");
});
