import { expect, test, type Page } from "./helpers/hydrated";
import { trackExternalRequests } from "./helpers/network";

const rows = (page: Page) =>
  page.getByRole("list", { name: "Pull requests" }).getByRole("listitem");

test("shows the sample-data marker, the header and My PRs by default", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Sample data", { exact: true })).toBeVisible();
  await expect(page.getByText(/Last fetched/)).toBeVisible();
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
      name: /Add proration for mid-cycle plan changes/,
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
    first.getByRole("button", { name: /^Open on GitHub/ }),
  ).toBeVisible();
});

test("Awaiting my review rows show author, files and line counts", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Awaiting my review" }).click();
  const first = rows(page).first();
  await expect(first).toContainText("priya-nair");
  await expect(first).toContainText("14 files");
  await expect(first).toContainText("+420");
  await expect(first).toContainText("188");
  await expect(first).toContainText("New");
  const labelled = rows(page).filter({
    hasText: "Draft: stream parser rewrite",
  });
  await expect(labelled).toContainText("Draft");
  await expect(labelled).toContainText("New", { useInnerText: true });
  await expect(labelled).toContainText("New changes since my review");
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

test("Refresh and row actions only show a notice and send nothing off the machine", async ({
  page,
}) => {
  const external = trackExternalRequests(page);
  await page.goto("/");
  const notice = page.getByRole("status");

  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(notice).toContainText("Not available yet");

  await rows(page)
    .first()
    .getByRole("button", { name: /^Open in app/ })
    .click();
  await expect(notice).toContainText("Not available yet");

  await rows(page)
    .first()
    .getByRole("button", { name: /^Open on GitHub/ })
    .click();
  await expect(notice).toContainText("Not available yet");

  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  expect(external).toEqual([]);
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

test("every CI, review and label state appears in the sample", async ({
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
  await expect(page.getByText("New", { exact: true }).first()).toBeVisible();
});
