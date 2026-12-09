import { expect, test } from "@playwright/test";

test("home page shows one main landmark with one h1", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

test("no other pages exist (FR-002)", async ({ request }) => {
  const response = await request.get("/about");
  expect(response.status()).toBe(404);
});
