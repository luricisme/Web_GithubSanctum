import { expect, test } from "./helpers/hydrated";

const background = (page: import("@playwright/test").Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("dark and light differ in the page background (FR-010)", async ({
  browser,
}) => {
  const read = async (colorScheme: "light" | "dark") => {
    const context = await browser.newContext({ colorScheme });
    const page = await context.newPage();
    await page.goto("/");
    const value = await background(page);
    await context.close();
    return value;
  };
  expect(await read("dark")).not.toBe(await read("light"));
});

test("the theme follows the system setting live, without a reload", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const light = await background(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => background(page)).not.toBe(light);
});

test("the first paint in dark already has the dark background (no flash)", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  const page = await context.newPage();
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      (window as unknown as { __bg: string }).__bg = getComputedStyle(
        document.body,
      ).backgroundColor;
    });
  });
  await page.goto("/");
  const early = await page.evaluate(
    () => (window as unknown as { __bg: string }).__bg,
  );
  expect(early).toBe(await background(page));
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => background(page)).not.toBe(early);
  await context.close();
});

// Feature 008, User Story 3 (contracts/theme-persistence.md): the in-app toggle.
const toggle = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Dark theme" });

test("the toggle switches the theme at once, with its label and pressed state, and no navigation", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "light" });
  const page = await context.newPage();
  await page.goto("/");
  const url = page.url();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(toggle(page).locator("svg")).toBeVisible();
  const before = await background(page);
  await toggle(page).click();
  await expect.poll(() => background(page)).not.toBe(before);
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  expect(page.url()).toBe(url);
  await context.close();
});

test("the choice survives a reload, a second page and a new session, and beats the system setting", async ({
  browser,
}) => {
  const first = await browser.newContext({ colorScheme: "light" });
  const page = await first.newPage();
  await page.goto("/");
  const light = await background(page);
  await toggle(page).click();
  const dark = await background(page);
  expect(dark).not.toBe(light);
  await page.reload();
  expect(await background(page)).toBe(dark);
  const second = await first.newPage();
  await second.goto("/setup");
  expect(await background(second)).toBe(dark);
  // A new browser session that starts from the saved storage state.
  const state = await first.storageState();
  await first.close();
  const next = await browser.newContext({
    colorScheme: "light",
    storageState: state,
  });
  const again = await next.newPage();
  await again.goto("/");
  expect(await background(again)).toBe(dark);
  await expect(toggle(again)).toHaveAttribute("aria-pressed", "true");
  await next.close();
});

test("a stored light beats a dark system, and the first paint already has it", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("gs-theme", "light");
    document.addEventListener("DOMContentLoaded", () => {
      (window as unknown as { __bg: string }).__bg = getComputedStyle(
        document.body,
      ).backgroundColor;
    });
  });
  await page.goto("/");
  const early = await page.evaluate(
    () => (window as unknown as { __bg: string }).__bg,
  );
  expect(early).toBe(await background(page));
  const dark = await browser.newContext({ colorScheme: "dark" });
  const plain = await dark.newPage();
  await plain.goto("/");
  expect(early).not.toBe(await background(plain));
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await dark.close();
  await context.close();
});

test("with storage blocked the page follows the system and the toggle still switches it", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "light" });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const boom = () => {
      throw new Error("storage blocked");
    };
    Storage.prototype.getItem = boom;
    Storage.prototype.setItem = boom;
  });
  await page.goto("/");
  const light = await background(page);
  await toggle(page).click();
  await expect.poll(() => background(page)).not.toBe(light);
  await context.close();
});

test("a stored value that is not light or dark is ignored", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "light" });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("gs-theme", "blue"));
  await page.goto("/");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  expect(
    await page.evaluate(() => document.documentElement.dataset.theme),
  ).toBe(undefined);
  await context.close();
});
