import { expect, test } from "@playwright/test";

import { APP_NAME } from "../../src/config/brand";

test("home page renders with brand name and title", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: APP_NAME }),
  ).toBeVisible();
  await expect(page).toHaveTitle(APP_NAME);
});

test("brand colour tokens are injected", async ({ page }) => {
  await page.goto("/");
  const background = await page.evaluate(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue("--background")
      .trim(),
  );
  expect(background).not.toBe("");
});
