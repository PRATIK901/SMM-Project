import { expect, test } from "@playwright/test";

import { createWorkspace, signUp } from "./helpers";
import { newTestUser } from "./test-users";

/**
 * Listening end to end: build a topic (keywords, exclusions, networks, a
 * theme group), see its metrics and charts, filter by data source, Bluesky
 * reposts and an advanced filter (bad ones are caught by the shared
 * parser), page and sort its messages, edit it and delete it.
 */
test("listening: topic builder, metrics, messages, filters", async ({
  page,
}) => {
  test.setTimeout(600_000);
  const owner = newTestUser("listening");
  const gotSession = await signUp(page, owner);
  test.skip(!gotSession, "Supabase email confirmation is ON.");
  await createWorkspace(page, `E2E Listening ${Date.now()}`);

  // A topic needs a group; a connected Instagram profile adds its own posts.
  await page.goto("/app/settings/groups");
  await page.getByLabel("Group name").fill("Brands");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(
    page.getByRole("cell", { name: "Brands", exact: true }),
  ).toBeVisible({ timeout: 60_000 });
  await page.goto("/app/settings/profiles");
  await page.getByRole("button", { name: "Connect a profile" }).click();
  const connect = page.getByRole("dialog", { name: "Connect a profile" });
  await connect
    .getByRole("button", { name: "Add demo profile for Instagram" })
    .click();
  await expect(connect).toBeHidden({ timeout: 60_000 });

  await page.goto("/app/listening");
  await expect(page.getByText("No topics yet")).toBeVisible();
  await page.getByRole("link", { name: "New topic" }).click();

  // Builder: the shared schema catches missing keywords first.
  await page.getByLabel("Name", { exact: true }).fill("Coffee talk");
  await page.getByRole("button", { name: "Create topic" }).click();
  await expect(page.getByText("Add at least one keyword.")).toBeVisible();
  await page.getByLabel("Keywords to include").fill("cold brew, oat milk");
  await page.getByLabel("Words to exclude").fill("giveaway");
  await page.getByRole("button", { name: "Add theme group" }).click();
  await page.getByLabel("Group name").fill("Drivers");
  await page.getByLabel("Theme", { exact: true }).fill("Price");
  await page.getByLabel("Theme keywords").fill("price, value");
  await page.getByRole("button", { name: "Create topic" }).click();

  await expect(page.getByRole("heading", { name: "Coffee talk" })).toBeVisible({
    timeout: 120_000,
  });
  const totals = page.getByRole("list", { name: "Totals" });
  await expect(totals.getByText("Volume")).toBeVisible();
  await expect(
    page.getByRole("img", { name: /Volume by day: line chart/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: /Sentiment by day: line chart/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("figure", { name: "Share by network" }),
  ).toBeVisible();
  await expect(
    page.getByRole("figure", { name: "Top keywords" }),
  ).toBeVisible();
  await expect(
    page.getByRole("figure", { name: "Top countries" }),
  ).toBeVisible();

  // Breakdown by a doc dimension.
  await page.getByLabel("Break down by").selectOption("sentiment");
  await expect(
    page.getByRole("heading", { name: "Metrics by sentiment" }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(
    page.getByRole("table", { name: "Metrics by sentiment" }),
  ).toContainText("positive");

  // Data source: only the connected profile's posts.
  await page.getByLabel("Data").selectOption("connected");
  await expect(page).toHaveURL(/source=connected/, { timeout: 60_000 });
  await page.getByText("Filters sent").click();
  await expect(page.getByText(/profile\.eq\(/)).toBeVisible();

  // Bluesky reposts toggle.
  await page.getByRole("checkbox", { name: "Include Bluesky reposts" }).click();
  await expect(page).toHaveURL(/reposts=1/, { timeout: 60_000 });

  // Advanced filters: a bad one is refused by the parser, a good one applied.
  await page.getByText("Advanced filters").click();
  const advanced = page.getByLabel(/One filter per line/);
  await advanced.fill("likes.gt(lots)");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("“lots” isn't a number.")).toBeVisible();
  await advanced.fill("likes.gte(0)");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/f=likes\.gte/, { timeout: 60_000 });

  // Messages tab keeps the filters; sort and page size.
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/source=/, { timeout: 60_000 });
  await page
    .getByRole("navigation", { name: "Topic views" })
    .getByRole("link", { name: "Messages" })
    .click();
  await expect(page.getByText(/messages? · page 1 of/)).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole("article").first()).toBeVisible();
  await page.getByLabel("Sort").selectOption("likes:desc");
  await expect(page).toHaveURL(/sort=likes(%3A|:)desc/, { timeout: 120_000 });
  await page.getByLabel("Per page").selectOption("100");
  await expect(page).toHaveURL(/limit=100/, { timeout: 120_000 });
  await page.getByText("All fields").first().click();
  await expect(page.getByText("document.theme_ids").first()).toBeVisible();

  // Edit: a new query collects again.
  await page.getByRole("link", { name: "Edit topic" }).click();
  await expect(page).toHaveURL(/\/edit$/, { timeout: 60_000 });
  // The new-topic form stays mounted (hidden) after navigating: use the
  // visible one.
  await page
    .getByLabel("Keywords to include")
    .filter({ visible: true })
    .fill("oat milk");
  await page.getByRole("button", { name: "Save topic" }).click();
  await expect(page.getByText(/collected again/)).toBeVisible({
    timeout: 120_000,
  });

  // Delete.
  await page.getByRole("button", { name: "Delete topic Coffee talk" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete topic" })
    .click();
  await expect(page).toHaveURL(/\/app\/listening$/, { timeout: 60_000 });
  await expect(page.getByText("No topics yet")).toBeVisible();
});
