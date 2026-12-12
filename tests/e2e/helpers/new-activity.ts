import { expect, type Page } from "@playwright/test";
import { fixtureAction, setFixtureVariant } from "./stack";

// The steps that make the new-activity states of feature 004 reachable on the fixture stack. Its
// clock is fixed, so "an hour later" is `ageOpenState`, and "something happened since" is the
// `later` variant of the fixture GitHub: one comment, one review and one commit by others (and one
// comment by me, which never counts) on lumen-works/billing-api#482.

export const F1 = "/pr/lumen-works/billing-api/482";

/** Opens F1 and waits until the page has told the server (the only write after a view). */
export async function openF1(page: Page): Promise<void> {
  const recorded = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && response.url().includes("/pr/"),
  );
  await page.goto(F1);
  await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
  await recorded;
}

export async function openInbox(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Pull requests" })).toBeVisible();
}

/** Switches the fixture GitHub to `later` and fetches the inbox again, as Refresh does. */
export async function refreshWithLater(page: Page): Promise<void> {
  await setFixtureVariant("later");
  await openInbox(page);
  await page.locator("header").getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("status").first()).toContainText("Updated");
  await page.reload();
}

/**
 * F1 opened once, an hour passes, the fixture GitHub moves to `later` and the inbox is fetched
 * again: the inbox row of #482 now has its badge, and the next opening starts a new visit.
 */
export async function withNewActivity(page: Page): Promise<void> {
  await openF1(page);
  await fixtureAction({ name: "ageOpenState", minutes: 45 });
  await refreshWithLater(page);
}
