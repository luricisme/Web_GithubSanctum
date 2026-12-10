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
