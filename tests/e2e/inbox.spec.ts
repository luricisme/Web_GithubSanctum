import { expect, test, type Page } from "./helpers/hydrated";
import { fixtureLog } from "./helpers/stack";
import { trackExternalRequests } from "./helpers/network";
import { MARKUP_TITLE } from "../support/seed-from-sample";

const rows = (page: Page) =>
  page.getByRole("list", { name: "Pull requests" }).getByRole("listitem");

test("shows the header, the real last-fetched time and My PRs by default, with no sample marker", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Sample data")).toHaveCount(0);
  await expect(page.getByText(/Last fetched/)).toContainText(
    "10 Dec 2026, 08:00 UTC",
  );
  await expect(page.getByRole("button", { name: "Refresh" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "My PRs" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("tab", { name: "Awaiting my review" }),
  ).toHaveAttribute("aria-selected", "false");
});

test("My PRs rows carry the fields from the product brief", async ({
  page,
}) => {
  await page.goto("/");
  const first = rows(page).first();
  await expect(
    first.getByRole("link", {
      name: /^Add proration for mid-cycle plan changes$/,
    }),
  ).toBeVisible();
  await expect(first).toContainText("lumen-works/billing-api");
  await expect(first).toContainText("#482");
  await expect(first).toContainText("feature/mine-01");
  await expect(first).toContainText("Failing");
  await expect(first).toContainText("Changes requested");
  await expect(first).toContainText("6 unresolved");
  // Relative time, with the exact time for assistive technology (FR-021).
  await expect(first.locator("time")).toHaveAttribute(
    "datetime",
    /2026-12-10T08:00:00/,
  );
  await expect(first.locator("time")).toContainText("just now");
  await expect(first.locator("time .sr-only")).toContainText("UTC");
  await expect(
    first.getByRole("button", { name: /^Open in app/ }),
  ).toBeVisible();
  await expect(
    first.getByRole("link", { name: /^Open on GitHub/ }),
  ).toBeVisible();
});

test("Awaiting my review rows show author, files and line counts, and the labels", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Awaiting my review" }).click();
  const first = rows(page).first();
  await expect(first).toContainText("priya-nair");
  await expect(first).toContainText("14 files");
  await expect(first).toContainText("+420");
  await expect(first).toContainText("188");
  const labelled = rows(page).filter({
    hasText: "Draft: stream parser rewrite",
  });
  await expect(labelled).toContainText("Draft");
  await expect(labelled).toContainText("New changes since my review");
  // The "new since I last opened" badge belongs to feature 004: no row shows it.
  await expect(page.getByText("New", { exact: true })).toHaveCount(0);
});

test("repository filter, search, sort and hide drafts change the rows", async ({
  page,
}) => {
  await page.goto("/");
  await expect(rows(page)).toHaveCount(13);

  const repository = page.getByRole("combobox", { name: "Repository" });
  await repository.selectOption({ label: "harbor-co/atlas" });
  await expect(rows(page)).toHaveCount(3);
  await repository.selectOption({ label: "All repositories" });
  await expect(rows(page)).toHaveCount(13);

  const search = page.getByRole("searchbox", { name: /Search/ });
  await search.fill("proration");
  await expect(rows(page)).toHaveCount(1);
  await search.fill("#455");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText(
    "Draft: rework the empty states",
  );
  await search.fill("");

  await expect(rows(page).first()).toContainText("#482");
  const sort = page.getByRole("combobox", { name: "Sort" });
  await sort.selectOption({ label: "Oldest updated" });
  await expect(rows(page).first()).toContainText("#431");
  await sort.selectOption({ label: "Newest updated" });

  await page.getByRole("switch", { name: "Hide drafts" }).click();
  await expect(rows(page)).toHaveCount(11);
});

test("Open on GitHub is a real link to the PR, in a new tab; Open in app waits for feature 004", async ({
  page,
}) => {
  const external = trackExternalRequests(page);
  await page.goto("/");
  const link = rows(page)
    .first()
    .getByRole("link", { name: /^Open on GitHub/ });
  await expect(link).toHaveAttribute(
    "href",
    "https://github.com/lumen-works/billing-api/pull/482",
  );
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);

  await rows(page)
    .first()
    .getByRole("button", { name: /^Open in app/ })
    .click();
  await expect(page.getByRole("status").last()).toContainText(
    "Not available yet",
  );
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  // Nothing was requested from outside this machine just by looking at the page.
  expect(external).toEqual([]);
});

test("a title with markup is shown as plain text and creates no element (spec FR-027)", async ({
  page,
}) => {
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await page.goto("/");
  await page.getByRole("tab", { name: "Awaiting my review" }).click();
  const row = rows(page).filter({ hasText: "onerror" });
  await expect(row).toHaveCount(1);
  await expect(row.getByRole("link").first()).toHaveText(MARKUP_TITLE);
  await expect(page.locator("main img[src='x']")).toHaveCount(0);
  await expect(page.locator("main script")).toHaveCount(0);
  expect(dialogs).toEqual([]);
});

test("opening the inbox asks GitHub for nothing and answers quickly (SC-001)", async ({
  page,
  request,
}) => {
  await request.get("/"); // warm up
  const before = (await fixtureLog()).length;
  const started = Date.now();
  const response = await request.get("/");
  const elapsed = Date.now() - started;
  expect(response.status()).toBe(200);
  expect(elapsed).toBeLessThan(1000);

  await page.goto("/");
  expect((await fixtureLog()).length).toBe(before);
});

test("at 1280 x 800 at least 10 rows are fully visible without scrolling (SC-003)", async ({
  page,
}) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1280, "desktop width only");
  await page.goto("/");
  const viewportHeight = page.viewportSize()!.height;
  const boxes = await rows(page).evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().bottom),
  );
  expect(
    boxes.filter((bottom) => bottom <= viewportHeight).length,
  ).toBeGreaterThanOrEqual(10);
});

test("every CI, review and label state appears in the data", async ({
  page,
}) => {
  await page.goto("/");
  const seen: string[] = [];
  for (const tab of ["My PRs", "Awaiting my review"]) {
    await page.getByRole("tab", { name: tab }).click();
    seen.push(
      await page.getByRole("list", { name: "Pull requests" }).innerText(),
    );
  }
  const all = seen.join("\n");
  for (const text of [
    "Passing",
    "Failing",
    "Pending",
    "No checks",
    "Approved",
    "Changes requested",
    "Review pending",
    "Draft",
    "New changes since my review",
  ]) {
    expect(all, text).toContain(text);
  }
});
