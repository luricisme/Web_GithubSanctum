import { expect, test, type Page } from "@playwright/test";

// US1 scenarios 1 to 7 on F1 (lumen-works/billing-api#482) and F2 (lumen-works/web-app#1207, a
// fork PR): the header, the description, the timeline, and that a fork reads like any other PR.

const F1 = "/pr/lumen-works/billing-api/482";
const F2 = "/pr/lumen-works/web-app/1207";

const timeline = (page: Page) =>
  page.getByRole("list", { name: "Timeline" }).getByRole("listitem");

test("opens from an inbox row and shows the header fields and the GitHub link", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("list", { name: "Pull requests" })
    .getByRole("listitem")
    .first()
    .getByRole("link", { name: /^Open in app/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`${F1}$`));

  const header = page.locator("main > header");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Add proration for mid-cycle plan changes",
    }),
  ).toBeVisible();
  await expect(header).toContainText("lumen-works/billing-api");
  await expect(header).toContainText("#482");
  await expect(header).toContainText("feature/mine-01 into main");
  await expect(header).toContainText("Failing");
  await expect(header).toContainText("Changes requested");
  await expect(header).not.toContainText("Draft");
  const github = header.getByRole("link", { name: "Open on GitHub" });
  await expect(github).toHaveAttribute(
    "href",
    "https://github.com/lumen-works/billing-api/pull/482",
  );
  await expect(github).toHaveAttribute("target", "_blank");
  await expect(github).toHaveAttribute("rel", "noopener noreferrer");
});

test("shows the description as formatted text", async ({ page }) => {
  await page.goto(F1);
  const description = page.getByRole("region", { name: "Description" });
  await expect(description).toContainText(
    "Adds proration for plan changes in the middle of a billing cycle.",
  );
  await expect(description.getByRole("listitem").first()).toContainText(
    "Charges the remaining days",
  );
  await expect(description.getByRole("table")).toContainText("downgrade");
  await expect(description.getByRole("checkbox")).toHaveCount(2);
  await expect(description.getByRole("checkbox").first()).toBeChecked();
  await expect(description.getByRole("checkbox").nth(1)).not.toBeChecked();
});

test("lists comments, reviews and commits in time order with verdict words", async ({
  page,
}) => {
  await page.goto(F1);
  const items = timeline(page);
  await expect(items).toHaveCount(9);
  const kinds = await items.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-kind")),
  );
  expect(kinds).toEqual([
    "commit",
    "commit",
    "review",
    "comment",
    "comment",
    "review",
    "commit",
    "comment",
    "review",
  ]);
  const times = await items
    .locator("time")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("datetime")!),
    );
  expect([...times].sort()).toEqual(times);

  await expect(items.nth(2)).toContainText("priya-nair");
  await expect(items.nth(2)).toContainText("Changes requested");
  await expect(items.nth(2)).toContainText(
    "Close. Please address the inline comments.",
  );
  await expect(items.nth(2)).toContainText("6 line comments");
  await expect(items.nth(5)).toContainText("Commented");
  await expect(items.nth(5)).toContainText("2 line comments");
  await expect(items.nth(3)).toContainText(
    "Also: does this respect the grace period?",
  );
  // A commit: headline, author, time and a 7-character id that links to GitHub.
  await expect(items.nth(0)).toContainText(
    "Add proration for mid-cycle plan changes",
  );
  await expect(items.nth(0)).toContainText("alex-rivera");
  const oid = items
    .nth(0)
    .getByRole("link", { name: /^Commit [0-9a-f]{7} on GitHub$/ });
  await expect(oid).toHaveAttribute("href", /^https:\/\/github\.com\//);
  await expect(oid).toHaveAttribute("rel", /noopener/);
  // The exact time is there for assistive technology.
  await expect(items.nth(0).locator("time .sr-only")).toContainText("UTC");
});

test("a suggestion is not part of the conversation and offers no apply control", async ({
  page,
}) => {
  await page.goto(F1);
  await expect(
    page.getByRole("button", { name: /apply|commit suggestion/i }),
  ).toHaveCount(0);
});

test("a fork PR reads exactly like the others", async ({ page }) => {
  await page.goto(F2);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Migrate the checkout form to the new validation library",
    }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/fork/i);
  const items = timeline(page);
  // The pending review is dropped; the dismissed one stays; a deleted user is "ghost".
  await expect(items).toHaveCount(6);
  await expect(items.filter({ hasText: "Dismissed" })).toHaveCount(1);
  await expect(items.filter({ hasText: "ghost" })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "RFC" })).toHaveAttribute(
    "href",
    "https://github.com/lumen-works/rfcs/pull/12",
  );
  await expect(page.getByRole("link", { name: "RFC" })).toHaveAttribute(
    "rel",
    "noopener noreferrer nofollow",
  );
});

test("?tab= picks the view, and anything unknown shows the Conversation", async ({
  page,
}) => {
  for (const tab of ["conversation", "nonsense"]) {
    await page.goto(`${F1}?tab=${tab}`);
    await expect(
      page.getByRole("region", { name: "Description" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Conversation" }),
    ).toHaveAttribute("aria-selected", "true");
  }
  await page.goto(`${F1}?tab=files`);
  await expect(
    page.getByRole("tab", { name: /^Files changed/ }),
  ).toHaveAttribute("aria-selected", "true");
  // Both views stay in the page; the one not shown is hidden.
  await expect(page.getByRole("region", { name: "Description" })).toBeHidden();
});
test("an address that is not a pull request says so and offers the way back", async ({
  page,
}) => {
  await page.goto("/pr/x/y/z");
  await expect(
    page.getByRole("heading", { name: "This address is not a pull request." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Back to inbox" }),
  ).toHaveAttribute("href", "/");
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("a pull request GitHub cannot find shows the not-found copy", async ({
  page,
}) => {
  await page.goto("/pr/harbor-co/atlas/9999");
  await expect(
    page.getByText(
      "This pull request cannot be found, or your token cannot read it.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to inbox" })).toBeVisible();
});
