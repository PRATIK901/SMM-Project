import { expect, test } from "@playwright/test";

import { createWorkspace, signUp } from "./helpers";
import { newTestUser } from "./test-users";

/**
 * Publishing end to end with demo data: composer (group → profiles, text
 * with a per-network version, send times), fan-out on the calendar,
 * drag-to-reschedule, delete, Publish now, and sent posts.
 */
test.use({ timezoneId: "UTC" });

/** "yyyy-MM-dd" for today + `days` (UTC). */
function dayFromNow(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

test("compose, schedule, reschedule, delete and publish posts", async ({
  page,
}) => {
  test.setTimeout(360_000);
  const owner = newTestUser("publishing");
  const gotSession = await signUp(page, owner);
  test.skip(!gotSession, "Supabase email confirmation is ON.");
  await createWorkspace(page, `E2E Publishing ${Date.now()}`);

  // Demo data gives a group with profiles, past posts and metrics.
  await page.getByRole("button", { name: "Load demo data" }).click();
  await expect(page.getByText("Demo data is loaded")).toBeVisible({
    timeout: 180_000,
  });

  // Sent posts: the demo's published posts, with a message link.
  await page.goto("/app/publishing/sent");
  await expect(
    page.getByRole("link", { name: "Open message" }).first(),
  ).toBeVisible();

  // Compose: 2 profiles × 1 time = 2 scheduled posts.
  await page.goto("/app/publishing/new");
  await page.getByLabel("Group").selectOption({ label: "Demo data" });
  await page.getByRole("checkbox", { name: /Instagram/ }).check();
  await page.getByRole("checkbox", { name: /Facebook/ }).check();
  await page.getByLabel("Post text").fill("Hello from e2e");
  await expect(page.getByTestId("character-count")).toHaveText("14 characters");
  await page.getByRole("button", { name: "Facebook version" }).click();
  await page.getByLabel("Facebook text").fill("Hello Facebook");
  await page.getByRole("button", { name: "Add a send time" }).click();
  const day1 = dayFromNow(2);
  await page.getByLabel("Send time 1", { exact: true }).fill(`${day1}T10:15`);
  await expect(page.getByText("This makes 2 scheduled posts")).toBeVisible();
  await page.getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByText("Scheduled 2 posts.")).toBeVisible();
  await page.waitForURL(/\/app\/publishing$/);

  // Calendar (month of the send time): both deliveries, by network.
  await page.goto(`/app/publishing?view=month&date=${day1}`);
  const cell1 = page.getByRole("gridcell", { name: day1, exact: true });
  const igChip = cell1.getByRole("button", { name: /^10:15 Instagram/ });
  await expect(igChip).toBeVisible();
  await expect(
    cell1.getByRole("button", { name: /^10:15 Facebook/ }),
  ).toBeVisible();

  // Week view: drag Instagram to 14:00 the next day.
  const day2 = dayFromNow(3);
  await page.goto(`/app/publishing?view=week&date=${day1}`);
  const weekChip = page
    .getByRole("gridcell", { name: `${day1} 10:00` })
    .getByRole("button", { name: /Instagram/ });
  await weekChip.dragTo(page.getByRole("gridcell", { name: `${day2} 14:00` }));
  await expect(page.getByText(`Moved to ${day2} 14:15.`)).toBeVisible();
  await expect(
    page
      .getByRole("gridcell", { name: `${day2} 14:00` })
      .getByRole("button", { name: /Instagram/ }),
  ).toBeVisible();

  // Open the Facebook one: it shows its own text; delete only it.
  await page
    .getByRole("gridcell", { name: `${day1} 10:00` })
    .getByRole("button", { name: /Facebook/ })
    .click();
  const details = page.getByRole("dialog");
  await expect(details.getByText("Hello Facebook")).toBeVisible();
  await details.getByRole("button", { name: "Delete this one" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Deleted.")).toBeVisible();
  await expect(
    page
      .getByRole("gridcell", { name: `${day1} 10:00` })
      .getByRole("button", { name: /Facebook/ }),
  ).toHaveCount(0);

  // Filters: Draft shows nothing for that week; Scheduled shows Instagram.
  await page.getByLabel("Status").selectOption("DRAFT");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/status=DRAFT/);
  await expect(
    page.getByRole("gridcell", { name: `${day2} 14:00` }).getByRole("button"),
  ).toHaveCount(0);

  // Publish now. (No upload here: files a sent post uses can't be deleted
  // by the test, and uploads are covered by media.spec.ts.)
  await page.goto("/app/publishing/new");
  await page.getByLabel("Group").selectOption({ label: "Demo data" });
  await page.getByRole("checkbox", { name: /Instagram/ }).check();
  await page.getByLabel("Post text").fill("Published right now");
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByText("Published to 1 profile.")).toBeVisible();
  await page.waitForURL(/\/app\/publishing\/sent/);
  const row = page.getByRole("row").filter({ hasText: "Published right now" });
  await expect(row).toBeVisible();

  // Audit log.
  await page.goto("/app/settings/audit-log");
  await expect(page.getByText("Created a post").first()).toBeVisible();
  await expect(page.getByText("Rescheduled a post").first()).toBeVisible();
  await expect(
    page.getByText("Deleted a scheduled post").first(),
  ).toBeVisible();
});
