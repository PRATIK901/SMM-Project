import { expect, test } from "@playwright/test";

import { createWorkspace, signUp } from "./helpers";
import { newTestUser } from "./test-users";

/**
 * Reports end to end on a demo Instagram profile: Profile Performance
 * (summary with the previous period, trend chart and its numbers), the
 * Instagram report (time zone label, formulas, demographics, premium
 * metrics locked on the Free plan), Post Performance (columns and sort),
 * Tag Performance, and CSV / PDF export.
 */
test("reports: profile, network, post and tag performance with export", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const owner = newTestUser("reports");
  const gotSession = await signUp(page, owner);
  test.skip(!gotSession, "Supabase email confirmation is ON.");
  await createWorkspace(page, `E2E Reports ${Date.now()}`);

  await page.goto("/app/settings/profiles");
  await page.getByRole("button", { name: "Connect a profile" }).click();
  const connect = page.getByRole("dialog", { name: "Connect a profile" });
  await connect
    .getByRole("button", { name: "Add demo profile for Instagram" })
    .click();
  await expect(connect).toBeHidden({ timeout: 60_000 });

  // Profile Performance.
  await page.goto("/app/reports");
  await expect(
    page.getByRole("heading", { name: "Profile Performance" }),
  ).toBeVisible({ timeout: 60_000 });
  const summary = page.getByRole("region", { name: "Summary" });
  await expect(summary.getByText("Impressions", { exact: true })).toBeVisible();
  await expect(summary.getByText(/previous period:/).first()).toBeVisible();
  await expect(
    page.getByRole("img", { name: /Daily trend: line chart/ }),
  ).toBeVisible();
  await page.getByText("Show the numbers").first().click();
  await expect(
    page
      .getByRole("table", { name: "Profiles" })
      .getByRole("img", { name: "Instagram" }),
  ).toBeVisible();

  // CSV and PDF export.
  const csv = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await csv).suggestedFilename()).toMatch(
    /^profile-performance-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/,
  );
  const pdf = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export PDF" }).click();
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);

  // The Instagram report.
  await page
    .getByRole("navigation", { name: "Reports" })
    .getByRole("link", { name: "Instagram" })
    .click();
  await expect(page.getByRole("heading", { name: "Instagram" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText(/time zone \(PST\/PDT\)/)).toBeVisible();
  const calculated = page.getByRole("table", {
    name: "Calculated profile metrics",
  });
  await expect(calculated).toContainText("Engagement Rate (per Follower)");
  await expect(calculated).toContainText(
    "Engagements = Likes + Comments + Shares + Saves + Story Replies",
  );
  await expect(
    page.getByRole("img", { name: /Followers by country: bar chart/ }),
  ).toBeVisible();
  // The Free plan doesn't include premium analytics.
  await expect(
    page.getByText(/need a plan with premium analytics/),
  ).toBeVisible();

  // Post Performance: add a column and sort by it.
  await page
    .getByRole("navigation", { name: "Reports" })
    .getByRole("link", { name: "Post Performance" })
    .click();
  const posts = page.getByRole("table", { name: "Posts" });
  await expect(posts).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: /^Columns/ }).click();
  await page.getByRole("menuitemcheckbox", { name: "Saves" }).click();
  await page.keyboard.press("Escape");
  await expect(
    posts.getByRole("columnheader", { name: /Saves/ }),
  ).toBeVisible();
  await posts.getByRole("link", { name: "Saves" }).click();
  await expect(
    posts.getByRole("columnheader", { name: /Saves/ }),
  ).toHaveAttribute("aria-sort", "descending");

  // Tag Performance.
  await page
    .getByRole("navigation", { name: "Reports" })
    .getByRole("link", { name: "Tag Performance" })
    .click();
  await expect(page.getByRole("table", { name: "Tags" })).toContainText(
    "No tag",
    { timeout: 60_000 },
  );
});
