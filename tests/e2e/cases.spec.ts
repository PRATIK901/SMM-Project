import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";
import { config } from "dotenv";
import pg from "pg";

import { createWorkspace, signUp } from "./helpers";
import { newTestUser } from "./test-users";

/**
 * Cases end to end: a queue with round-robin assignment (Settings), a case
 * created from an inbox message into it, then on the case page an
 * internal comment, a status change, a tag, a reply (SENT) and the
 * history; the Cases list's "My cases" view and a status filter.
 */
config({ path: [".env.local", ".env"], quiet: true });

async function sql(text: string, values: unknown[]) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(text, values);
  } finally {
    await db.end();
  }
}

async function openSettings(page: Page, name: string) {
  await page.goto("/app/settings/general");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name })
    .click();
  await page.waitForURL(`**/app/settings/${name.toLowerCase()}`);
}

test("cases: round-robin queue, case page actions and the cases list", async ({
  page,
}) => {
  test.setTimeout(300_000);
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL),
    "Needs direct database access to seed a tag.",
  );

  const owner = newTestUser("cases");
  const gotSession = await signUp(page, owner);
  test.skip(!gotSession, "Supabase email confirmation is ON.");
  const workspaceName = `E2E Cases ${Date.now()}`;
  await createWorkspace(page, workspaceName);

  // A team with the owner, and a queue that assigns round-robin.
  await openSettings(page, "Teams");
  await page.getByRole("button", { name: "New team" }).click();
  const teamDialog = page.getByRole("dialog", { name: "New team" });
  await teamDialog.getByLabel("Name").fill("Care");
  await teamDialog.getByRole("checkbox", { name: owner.name }).click();
  await teamDialog.getByRole("button", { name: "Create team" }).click();
  await expect(page.getByRole("row", { name: /Care/ })).toBeVisible();

  await openSettings(page, "Queues");
  await page.getByRole("button", { name: "New queue" }).click();
  const queueDialog = page.getByRole("dialog", { name: "New queue" });
  await queueDialog.getByLabel("Name").fill("Escalations");
  await queueDialog.getByRole("checkbox", { name: "Care" }).click();
  await queueDialog
    .getByRole("checkbox", { name: "Assign new cases round-robin" })
    .click();
  await queueDialog.getByRole("button", { name: "Create queue" }).click();
  await expect(page.getByRole("row", { name: /Escalations/ })).toContainText(
    "On",
  );

  // A demo profile brings messages; seed a tag.
  await page.goto("/app/settings/profiles");
  await page.getByRole("button", { name: "Connect a profile" }).click();
  const connect = page.getByRole("dialog", { name: "Connect a profile" });
  await connect
    .getByRole("button", { name: "Add demo profile for Instagram" })
    .click();
  await expect(connect).toBeHidden({ timeout: 60_000 });
  const tagText = `Billing ${randomUUID().slice(0, 6)}`;
  await sql(
    `INSERT INTO "tags" ("id", "workspaceId", "text", "type", "anyGroup", "updatedAt")
     SELECT gen_random_uuid(), id, $2, 'LABEL', true, now() FROM "workspaces" WHERE name = $1`,
    [workspaceName, tagText],
  );

  // Create a case from an Instagram DM into the queue.
  await page.goto("/app/inbox");
  await page.getByRole("button", { name: "Message types" }).click();
  await page.getByRole("menuitemcheckbox", { name: "IG DM" }).click();
  await page.keyboard.press("Escape");
  await page
    .getByRole("list", { name: "Messages" })
    .getByRole("listitem")
    .first()
    .getByRole("button", { name: /^Open message from / })
    .click();
  const detail = page.getByRole("article", { name: "Message details" });
  await detail.getByRole("button", { name: "Create case" }).click();
  const caseDialog = page.getByRole("dialog", { name: "Create case" });
  await caseDialog.getByLabel("Type").selectOption("SUPPORT");
  await caseDialog.getByLabel("Queue").selectOption({ label: "Escalations" });
  await expect(caseDialog.getByText(/assigns new cases in turn/)).toBeVisible();
  await caseDialog.getByRole("button", { name: "Create case" }).click();
  await expect(page.getByText("Case created.")).toBeVisible();
  await detail
    .getByRole("region", { name: "Case" })
    .getByRole("link", { name: "Support" })
    .click();

  // The case page: assigned by the queue's rule, to the owner.
  // The first visit compiles the page in dev, which can be slow.
  await expect(page).toHaveURL(/\/app\/cases\/[0-9a-f-]{36}$/, {
    timeout: 60_000,
  });
  const fields = page.getByRole("region", { name: "Case fields" });
  await expect(fields.getByText(owner.name)).toBeVisible();
  const details = page.getByRole("region", { name: "Case details" });
  await expect(details.getByText("Queue round-robin")).toBeVisible();
  const timeline = page.getByRole("region", { name: "Timeline" });
  await expect(timeline.getByText(/Created the case/)).toBeVisible();
  await expect(timeline.getByText(/\(queue round-robin\)/)).toBeVisible();
  await expect(timeline.getByText("First message")).toBeVisible();

  // Internal comment.
  const composer = page.getByRole("form", { name: "Write in this case" });
  await composer.getByLabel("Comment").fill("Checking the invoice.");
  await composer.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByText("Comment added.")).toBeVisible();
  await expect(
    timeline.getByRole("article", { name: `Comment by ${owner.name}` }),
  ).toContainText("Checking the invoice.");

  // Status change, in the history.
  await fields.getByLabel("Status").selectOption("ON_HOLD");
  await expect(page.getByText("Status changed.")).toBeVisible();
  await expect(timeline.getByText("Status: Open → On hold")).toBeVisible();
  await expect(details.getByText("Never")).toBeVisible();

  // Tag, with who added it.
  const tags = page.getByRole("region", { name: "Tags" });
  await tags.getByRole("button", { name: "Add tag" }).click();
  await page.getByRole("menuitem", { name: tagText }).click();
  await expect(tags.getByText(`Added by ${owner.name}`)).toBeVisible();
  await expect(timeline.getByText(`Added tag “${tagText}”`)).toBeVisible();

  // Reply from the case: it joins the case as a sent message.
  await composer.getByRole("radio", { name: "Reply" }).click();
  await composer.getByLabel("Reply", { exact: true }).fill("We're on it!");
  await composer.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();
  await expect(
    timeline.getByRole("article", { name: /^Sent message from / }),
  ).toContainText("We're on it!");

  // Close it: last closed time is set.
  await fields.getByLabel("Status").selectOption("CLOSED");
  await expect(timeline.getByText("Status: On hold → Closed")).toBeVisible();
  await expect(details.getByText("Never")).toHaveCount(0);

  // The Cases list: "My cases" and the queue view, then a status filter.
  await page.getByRole("link", { name: "All cases" }).click();
  const views = page.getByRole("navigation", { name: "Case views" });
  await views.getByRole("link", { name: /My cases/ }).click();
  const table = page.getByRole("table", { name: "Cases" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await views.getByRole("link", { name: /Escalations/ }).click();
  await expect(table.getByRole("row")).toHaveCount(2);
  await page.getByRole("button", { name: "Status" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Open" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("No cases match.")).toBeVisible();

  // Every change is in the audit log.
  await page.goto("/app/settings/audit-log");
  for (const label of [
    "Created a case",
    "Commented on a case",
    "Changed a case",
    "Tagged a case",
  ]) {
    await expect(page.getByText(label).first()).toBeVisible();
  }
});
