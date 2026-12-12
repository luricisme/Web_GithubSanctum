import { expect, type Page } from "@playwright/test";
import { resetStack, setFixtureMode } from "./stack";

// The honest states of the PR page (feature 004, US5) that only appear when GitHub misbehaves.
// They change the stack, so the tests that use them are @stateful or run in the one-worker visual
// pass; each helper leaves the page on the state it names.

export const F1 = "/pr/lumen-works/billing-api/482";

async function loadedLive(page: Page) {
  await page.goto(F1);
  await expect(page.getByText(/^Loaded \d{2}:\d{2}/)).toBeVisible();
}

/** F1 read once from GitHub, then GitHub fails: the stored copy with its notice. */
export async function showStoredCopy(page: Page) {
  await resetStack();
  await loadedLive(page);
  await setFixtureMode("server_error");
  await page.reload();
  await expect(page.locator('[data-pr-notice="stored"]')).toBeVisible();
}

/** F1 with a part of the data GitHub did not give: the partial notice above the content. */
export async function showPartial(page: Page) {
  await resetStack();
  await setFixtureMode("sso_partial");
  await page.goto(F1);
  await expect(page.locator('[data-pr-notice="partial"]')).toBeVisible();
}

/**
 * F1 never read and GitHub failing: the error with no stored copy. Unlike the rate limit its text
 * holds no time of the real clock, so a screenshot of it is the same on every run.
 */
export async function showUnavailableError(page: Page) {
  await resetStack();
  await setFixtureMode("server_error");
  await page.goto(F1);
  await expect(page.locator('[data-pr-state="error"]')).toBeVisible();
}

/** F1 never read and GitHub rate limited: the error with no stored copy to fall back on. */
export async function showRateLimitedError(page: Page) {
  await resetStack();
  await setFixtureMode("rate_limited");
  await page.goto(F1);
  await expect(page.locator('[data-pr-state="error"]')).toBeVisible();
}
