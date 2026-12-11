import { expect, test, type Page } from "@playwright/test";
import {
  F1,
  openF1 as open,
  openInbox as inbox,
  refreshWithLater,
  withNewActivity,
} from "./helpers/new-activity";
import {
  fixtureAction,
  fixtureLog,
  resetStack,
  setFixtureMode,
  setFixtureVariant,
} from "./helpers/stack";

// US4 scenarios 1 to 7 on F1 (lumen-works/billing-api#482). The fixture clock is fixed, so "an
// hour later" is made with `ageOpenState`, and "something happened since" with the `later` variant:
// one comment, one review and one commit by others and one comment by me (never counted).

const row = (page: Page, number: number) =>
  page
    .getByRole("list", { name: "Pull requests" })
    .getByRole("listitem")
    .filter({ hasText: `#${number}` })
    .first();
const badge = (page: Page) => row(page, 482).locator("[data-new-badge]");

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("no row shows a badge before its PR has been opened, even with activity", async ({
    page,
  }) => {
    await inbox(page);
    await expect(page.locator("[data-new-badge]")).toHaveCount(0);
    await setFixtureVariant("later");
    await page
      .locator("header")
      .getByRole("button", { name: "Refresh" })
      .click();
    await expect(page.getByRole("status").first()).toContainText("Updated");
    await page.reload();
    await expect(page.locator("[data-new-badge]")).toHaveCount(0);
  });

  test("the badge counts what others did since I opened the PR, not my own comment, and opening clears it", async ({
    page,
  }) => {
    await open(page);
    await inbox(page);
    await expect(badge(page)).toHaveCount(0);

    // An hour passes, then three things happen: a comment, a review and a commit by others.
    await fixtureAction({ name: "ageOpenState", minutes: 45 });
    await refreshWithLater(page);
    await expect(badge(page)).toHaveText("new: 1 comment, 1 review, 1 commit");
    // Words for assistive technology as well, and the word "new" itself, not a colour.
    await expect(badge(page)).toHaveAttribute(
      "aria-label",
      "New since you last opened it: 1 comment, 1 review, 1 commit",
    );
    // A PR nobody touched has no badge.
    await expect(row(page, 479).locator("[data-new-badge]")).toHaveCount(0);

    await open(page);
    await inbox(page);
    await expect(badge(page)).toHaveCount(0);
  });

  test("a second visit marks the new items in the timeline, a thread and the panel, but not mine", async ({
    page,
  }) => {
    await withNewActivity(page);
    await open(page);

    const marker = (id: string) =>
      page.locator(`#timeline-${id}`).locator("[data-new-marker]");
    await expect(marker("IC_f1_4")).toHaveText("New");
    await expect(marker("PRR_f1_4")).toHaveText("New");
    await expect(
      page
        .locator('li[data-item-id="PRC_f1_4"], li[data-kind="commit"]')
        .filter({ hasText: "Update the changelog" })
        .locator("[data-new-marker]"),
    ).toHaveText("New");
    // My own comment and the older items carry no marker.
    await expect(marker("IC_f1_5")).toHaveCount(0);
    await expect(marker("IC_f1_1")).toHaveCount(0);
    await expect(
      page.getByRole("list", { name: "Timeline" }).locator("[data-new-marker]"),
    ).toHaveCount(3);

    // In the panel: the new comment and the thread with a new reply.
    const wide = page.viewportSize()!.width >= 1024;
    if (!wide) await page.getByText(/^Threads and comments \(\d+\)$/).click();
    await expect(
      page
        .getByRole("button", {
          name: /One more thing: please update the changelog/,
        })
        .locator("[data-new-marker]"),
    ).toHaveText("New");
    await expect(
      page
        .getByRole("button", { name: /src\/proration\/calc\.ts:8 / })
        .locator("[data-new-marker]"),
    ).toHaveText("New");

    // In the thread itself, on the Files changed view.
    await page.getByRole("tab", { name: /^Files changed/ }).click();
    const thread = page.locator('[data-thread-id="PRT_f1_1"]').first();
    await expect(thread.locator("[data-new-marker]")).toHaveCount(1);
    await expect(thread).toContainText("Thanks, that reads clearly now.");
  });

  test("a reload or Refresh stays in the same visit: the markers remain", async ({
    page,
  }) => {
    await withNewActivity(page);
    await open(page);
    await expect(
      page.getByRole("list", { name: "Timeline" }).locator("[data-new-marker]"),
    ).toHaveCount(3);

    await open(page); // a reload, seconds later: the same visit
    await expect(
      page.getByRole("list", { name: "Timeline" }).locator("[data-new-marker]"),
    ).toHaveCount(3);
  });

  test("the badge is read from stored data, so it is right with GitHub down", async ({
    page,
  }) => {
    await withNewActivity(page);
    await setFixtureMode("server_error");
    const before = (await fixtureLog()).length;
    await inbox(page);
    await expect(badge(page)).toHaveText("new: 1 comment, 1 review, 1 commit");
    // Opening the inbox asked GitHub for nothing.
    expect((await fixtureLog()).length).toBe(before);
  });

  test("reading a stored copy does not record an opening: the badge stays", async ({
    page,
  }) => {
    await withNewActivity(page);
    await expect(badge(page)).toHaveCount(1);

    // GitHub is unreachable: the page shows the stored copy, with its notice.
    await setFixtureMode("server_error");
    const posts: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().includes("/pr/")) {
        posts.push(request.url());
      }
    });
    await page.goto(F1);
    await expect(page.getByText(/may be out of date/)).toBeVisible();
    await page.waitForTimeout(1_000);
    expect(posts).toEqual([]);

    await inbox(page);
    await expect(badge(page)).toHaveText("new: 1 comment, 1 review, 1 commit");
  });

  test("the sample PRs with new activity show their counts once they have been opened", async ({
    page,
  }) => {
    await fixtureAction({ name: "openAll" });
    await inbox(page);
    const badges = page.locator("[data-new-badge]");
    expect(await badges.count()).toBeGreaterThan(0);
    for (const text of await badges.allInnerTexts()) {
      expect(text).toMatch(/^new: \d+\+? (comment|review|commit)s?/);
    }
    // The badge is in both tabs.
    await page.getByRole("tab", { name: "Awaiting my review" }).click();
    await expect(
      page.locator("[data-new-badge]:visible").first(),
    ).toBeVisible();
  });
});
