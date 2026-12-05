import { expect, test } from "@playwright/test";

import { createWorkspace, signUp } from "./helpers";
import { newTestUser } from "./test-users";

/**
 * Social profiles end to end: Settings → Profiles (demo profiles, status,
 * sync, disconnect, remove) and Load / Clear demo data on Home.
 */
test.describe("social profiles and demo data", () => {
  test.describe.configure({ mode: "serial" });

  test("connect, sync, disconnect and remove a demo profile", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const owner = newTestUser("profiles");
    const gotSession = await signUp(page, owner);
    test.skip(!gotSession, "Supabase email confirmation is ON.");
    await createWorkspace(page, `E2E Profiles ${Date.now()}`);

    await page.goto("/app/settings/profiles");
    await expect(page.getByText("0 connected profiles")).toBeVisible();
    await expect(page.getByText("No profiles yet.")).toBeVisible();

    await page.getByRole("button", { name: "Connect a profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Connect a profile" });
    for (const network of [
      "X",
      "Facebook",
      "Instagram",
      "LinkedIn",
      "YouTube",
      "Pinterest",
      "TikTok",
      "Google My Business",
      "WhatsApp",
      "Apple App Store",
      "Google Play Store",
      "Threads",
      "Bluesky",
    ]) {
      await expect(
        dialog.getByRole("button", {
          name: `Add demo profile for ${network}`,
          exact: true,
        }),
      ).toBeVisible();
    }
    await dialog
      .getByRole("button", { name: "Add demo profile for Instagram" })
      .click();
    await expect(dialog).toBeHidden({ timeout: 60_000 });
    await expect(page.getByText("Demo Instagram profile added.")).toBeVisible();

    const row = page.getByRole("row").filter({ hasText: "Instagram" });
    await expect(row.getByText("Connected", { exact: true })).toBeVisible();
    await expect(row.getByText("Demo", { exact: true })).toBeVisible();
    await expect(row.getByRole("cell", { name: "Never" })).toHaveCount(0);
    // Capabilities: Instagram publishes and replies; Like is never offered.
    await expect(row.getByText(/Publish · Inbox · Reply/)).toBeVisible();
    await expect(row.getByText(/Like/)).toHaveCount(0);
    await expect(page.getByText("1 connected profile.")).toBeVisible();

    await row.getByRole("button", { name: /^Sync / }).click();
    await expect(page.getByText("Up to date.")).toBeVisible({
      timeout: 30_000,
    });

    await row.getByRole("button", { name: /^Disconnect / }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Disconnect" })
      .click();
    await expect(row.getByText("Disconnected", { exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: /^Sync / })).toHaveCount(0);
    await expect(page.getByText("0 connected profiles")).toBeVisible();

    await row.getByRole("button", { name: /^Remove / }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Remove profile" })
      .click();
    await expect(page.getByText("No profiles yet.")).toBeVisible();
  });

  test("load and clear demo data from Home", async ({ page }) => {
    // Loading writes 90 days of data for 13 profiles.
    test.setTimeout(300_000);
    const owner = newTestUser("demodata");
    const gotSession = await signUp(page, owner);
    test.skip(!gotSession, "Supabase email confirmation is ON.");
    await createWorkspace(page, `E2E Demo ${Date.now()}`);

    await expect(
      page.getByRole("heading", { name: "Explore with demo data" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Load demo data" }).click();
    await expect(
      page.getByText("Loaded 13 demo profiles with 90 days of history."),
    ).toBeVisible({ timeout: 240_000 });
    await expect(
      page.getByRole("heading", { name: "Demo data is loaded" }),
    ).toBeVisible();

    await page.goto("/app/settings/profiles");
    await expect(page.getByText("13 connected profiles.")).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: "Demo data" }),
    ).toHaveCount(13);

    await page.goto("/app");
    await page.getByRole("button", { name: "Clear demo data" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Clear demo data" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Explore with demo data" }),
    ).toBeVisible({ timeout: 60_000 });
  });
});
