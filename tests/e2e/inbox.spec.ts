import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";
import { config } from "dotenv";
import pg from "pg";

import { createWorkspace, signUp } from "./helpers";
import { newTestUser } from "./test-users";

/**
 * The shared inbox end to end: list and detail for a demo profile's
 * messages, a doc post-type filter, reply / tag / complete / case actions,
 * bulk complete, and a new message arriving live (Supabase Realtime)
 * without a reload.
 */
config({ path: [".env.local", ".env"], quiet: true });

async function sql<T extends pg.QueryResultRow>(
  text: string,
  values: unknown[],
): Promise<T[]> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return (await db.query<T>(text, values)).rows;
  } finally {
    await db.end();
  }
}

const messageList = (page: Page) =>
  page.getByRole("list", { name: "Messages" });
const detail = (page: Page) =>
  page.getByRole("article", { name: "Message details" });

test("inbox: filter, act on messages, and receive new ones live", async ({
  page,
}) => {
  test.setTimeout(300_000);
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL),
    "Needs direct database access to seed a tag and a live message.",
  );

  const owner = newTestUser("inbox");
  const gotSession = await signUp(page, owner);
  test.skip(!gotSession, "Supabase email confirmation is ON.");
  const workspaceName = `E2E Inbox ${Date.now()}`;
  await createWorkspace(page, workspaceName);

  // A demo Instagram profile brings 30 days of messages.
  await page.goto("/app/settings/profiles");
  await page.getByRole("button", { name: "Connect a profile" }).click();
  const dialog = page.getByRole("dialog", { name: "Connect a profile" });
  await dialog
    .getByRole("button", { name: "Add demo profile for Instagram" })
    .click();
  await expect(dialog).toBeHidden({ timeout: 60_000 });
  const tagText = `Urgent ${randomUUID().slice(0, 6)}`;
  await sql(
    `INSERT INTO "tags" ("id", "workspaceId", "text", "type", "anyGroup", "updatedAt")
     SELECT gen_random_uuid(), id, $2, 'LABEL', true, now() FROM "workspaces" WHERE name = $1`,
    [workspaceName, tagText],
  );

  await page.getByRole("link", { name: "Inbox" }).first().click();
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible();
  await expect(messageList(page).getByRole("listitem").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("Live", { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  // Filter by a post type from the doc's table: Instagram DMs only.
  await page.getByRole("button", { name: "Message types" }).click();
  await page.getByRole("menuitemcheckbox", { name: "IG DM" }).click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Message types (1)" }),
  ).toBeVisible();
  const rows = messageList(page).getByRole("listitem");
  // Each inbox API call takes several seconds on the dev server (first
  // compile plus the round trip to Supabase), so allow as long as the
  // first list load above.
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  for (const text of await rows.allInnerTexts()) {
    expect(text).toContain("IG DM");
  }

  // Open one: author, text, actions. Demo profiles can't like.
  await rows
    .first()
    .getByRole("button", { name: /^Open message from / })
    .click();
  await expect(detail(page)).toBeVisible({ timeout: 30_000 });
  await expect(detail(page).getByText("IG DM")).toBeVisible();
  await expect(detail(page).getByRole("button", { name: "Like" })).toHaveCount(
    0,
  );

  // Reply.
  await detail(page).getByLabel("Reply").fill("Thanks, we're on it!");
  await detail(page).getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();
  const history = detail(page).getByRole("region", { name: "Action history" });
  await expect(history.getByText(/Replied by E2E inbox/)).toBeVisible();
  await expect(
    detail(page)
      .getByRole("region", { name: "Replies" })
      .getByText("Thanks, we're on it!"),
  ).toBeVisible();
  await expect(
    detail(page)
      .getByRole("region", { name: "Response times" })
      .getByText("First reply"),
  ).toBeVisible();

  // Tag and complete.
  await detail(page).getByRole("button", { name: "Add tag" }).click();
  await page.getByRole("menuitem", { name: tagText }).click();
  await expect(page.getByText(`Tagged “${tagText}”.`)).toBeVisible();
  await expect(
    detail(page).getByRole("region", { name: "Tags" }).getByText(tagText),
  ).toBeVisible();
  await detail(page).getByRole("button", { name: "Complete" }).click();
  await expect(
    detail(page).getByText("Completed", { exact: true }),
  ).toBeVisible();

  // Create a case from it.
  await detail(page).getByRole("button", { name: "Create case" }).click();
  const caseDialog = page.getByRole("dialog", { name: "Create case" });
  await caseDialog.getByLabel("Type").selectOption("SUPPORT");
  await caseDialog.getByRole("button", { name: "Create case" }).click();
  await expect(page.getByText("Case created.")).toBeVisible();
  await expect(
    detail(page)
      .getByRole("region", { name: "Case" })
      .getByText(/Support · Open/),
  ).toBeVisible();

  // Bulk: select two messages and complete them.
  await page.getByRole("button", { name: "Clear filters" }).click();
  const all = messageList(page).getByRole("listitem");
  await all.nth(0).getByRole("checkbox").click();
  await all.nth(1).getByRole("checkbox").click();
  const toolbar = page.getByRole("toolbar", { name: "Bulk actions" });
  await expect(toolbar.getByText("2 selected")).toBeVisible();
  await toolbar.getByRole("button", { name: "Complete" }).click();
  await expect(page.getByText("Marked complete.")).toBeVisible();
  await expect(toolbar).toBeHidden();

  // A message stored by the server shows up without a reload.
  const liveText = `Live message ${randomUUID().slice(0, 8)}`;
  await sql(
    `INSERT INTO "messages" ("id", "workspaceId", "profileId", "guid", "network", "postType", "text", "fromName", "createdTime", "hashtags", "updatedAt")
     SELECT gen_random_uuid(), w.id, p.id, 'e2e-live-' || gen_random_uuid(), 'INSTAGRAM', 'INSTAGRAM_DIRECT_MESSAGE',
            $2, 'Live Sender', now(), '{}', now()
       FROM "workspaces" w JOIN "social_profiles" p ON p."workspaceId" = w.id
      WHERE w.name = $1`,
    [workspaceName, liveText],
  );
  await expect(messageList(page).getByText(liveText)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("1 new message arrived.")).toBeVisible();

  // Every action is in the audit log.
  await page.goto("/app/settings/audit-log");
  for (const label of [
    "Replied to a message",
    "Tagged a message",
    "Completed a message",
    "Created a case",
    "Added a message to a case",
  ]) {
    await expect(page.getByText(label).first()).toBeVisible();
  }
});
