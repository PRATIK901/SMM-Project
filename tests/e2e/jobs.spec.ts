import { expect, type Page, test } from "@playwright/test";
import { config } from "dotenv";
import pg from "pg";

import { createWorkspace, signUp } from "./helpers";
import { newTestUser } from "./test-users";

/**
 * Background jobs end to end: the tick route's secret, jobs running for a
 * demo profile, and Settings > System (owners only) with Retry.
 */
config({ path: [".env.local", ".env"], quiet: true });
const SECRET = process.env.JOBS_SECRET;

async function tick(page: Page, secret = SECRET) {
  return page.request.post("/api/jobs/tick", {
    headers: secret ? { "x-jobs-secret": secret } : {},
  });
}

test("ticks run jobs; owners see them and retry failures", async ({ page }) => {
  test.setTimeout(300_000);
  test.skip(!SECRET, "JOBS_SECRET is not set in .env.local.");
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL),
    "Needs direct database access to seed a failed job.",
  );

  // The route refuses calls without the right secret.
  expect((await tick(page, "")).status()).toBe(401);
  expect((await tick(page, "x".repeat(43))).status()).toBe(401);

  const owner = newTestUser("jobs");
  const gotSession = await signUp(page, owner);
  test.skip(!gotSession, "Supabase email confirmation is ON.");
  const workspaceName = `E2E Jobs ${Date.now()}`;
  await createWorkspace(page, workspaceName);

  // Settings > System is in the owner's settings menu; nothing has run yet.
  await page.goto("/app/settings/general");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name: "System" })
    .click();
  await expect(page.getByRole("heading", { name: "System" })).toBeVisible();
  await expect(page.getByText("No job has finished yet.")).toBeVisible();

  // A demo profile gives the tick something to sync.
  await page.goto("/app/settings/profiles");
  await page.getByRole("button", { name: "Connect a profile" }).click();
  const dialog = page.getByRole("dialog", { name: "Connect a profile" });
  await dialog
    .getByRole("button", { name: "Add demo profile for Instagram" })
    .click();
  await expect(dialog).toBeHidden({ timeout: 60_000 });

  const response = await tick(page);
  expect(response.status()).toBe(202);
  expect((await response.json()).queued.recurring).toBeGreaterThan(0);

  // Jobs run after the reply: reload until they show as succeeded.
  await page.goto("/app/settings/system");
  const syncRow = page
    .getByRole("row")
    .filter({ hasText: "Sync messages" })
    .first();
  await expect(async () => {
    await page.reload();
    await expect(syncRow.getByText("Succeeded")).toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 120_000 });
  await expect(syncRow.getByText(/new messages?\./)).toBeVisible();
  await expect(page.getByText("No job has finished yet.")).toHaveCount(0);

  // A failed job (seeded) can be retried, and then runs.
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "jobs" ("id", "workspaceId", "type", "payload", "status", "attempts", "lastError", "dedupeKey", "finishedAt", "updatedAt")
       SELECT gen_random_uuid(), w.id, 'SYNC_PROFILE_METRICS', jsonb_build_object('profileId', p.id), 'FAILED', 5,
              'Network down (seeded by e2e)', 'e2e-failed-' || w.id, now(), now()
         FROM "workspaces" w JOIN "social_profiles" p ON p."workspaceId" = w.id
        WHERE w.name = $1`,
      [workspaceName],
    );
  } finally {
    await db.end();
  }
  await page.getByRole("link", { name: "Failed", exact: true }).click();
  await expect(page).toHaveURL(/status=FAILED/);
  const failedRow = page
    .getByRole("row")
    .filter({ hasText: "Network down (seeded by e2e)" });
  await expect(failedRow.getByText("5 of 5")).toBeVisible();
  await failedRow.getByRole("button", { name: /^Retry / }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Retry" })
    .click();
  await expect(page.getByText("Queued to run again.")).toBeVisible();
  await expect(failedRow).toHaveCount(0);

  expect((await tick(page)).status()).toBe(202);
  await page.goto("/app/settings/system?status=SUCCEEDED");
  await expect(async () => {
    await page.reload();
    await expect(
      page
        .getByRole("row")
        .filter({ hasText: "Sync profile metrics" })
        .filter({ hasText: "0 of 5" })
        .or(
          page
            .getByRole("row")
            .filter({ hasText: "Sync profile metrics" })
            .filter({ hasText: "1 of 5" }),
        )
        .first(),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 120_000 });

  await page.goto("/app/settings/audit-log");
  await expect(page.getByText("Retried a background job")).toBeVisible();
});
