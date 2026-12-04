import { type Browser, expect, type Page, test } from "@playwright/test";

import {
  createWorkspace,
  fillSignUp,
  logIn,
  logOut,
  signUp,
  type TestUser,
} from "./helpers";
import { newTestUser } from "./test-users";

/**
 * Workspace administration end to end: the app shell, every settings page,
 * inviting people with roles, and what each role can see.
 */
test.describe("workspace administration", () => {
  test.describe.configure({ mode: "serial" });

  const owner = newTestUser("owner");
  const admin = newTestUser("admin");
  const viewer = newTestUser("viewer");
  const workspaceName = `E2E Admin ${Date.now()}`;
  const links: Record<"admin" | "viewer", string> = { admin: "", viewer: "" };

  async function ownerPage(browser: Browser) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/login");
    await logIn(page, owner.email, owner.password);
    await page.waitForURL("**/app");
    return page;
  }

  async function openSettings(page: Page, tab: string) {
    await page
      .getByRole("navigation", { name: "Settings" })
      .getByRole("link", { name: tab })
      .click();
    await page.waitForURL(
      `**/app/settings/${tab.toLowerCase().replace(" ", "-")}`,
    );
  }

  test("owner signs up and sees the app shell", async ({ page }) => {
    const gotSession = await signUp(page, owner);
    test.skip(!gotSession, "Supabase email confirmation is ON.");
    await createWorkspace(page, workspaceName);

    const nav = page.getByRole("navigation", { name: "Main" });
    for (const label of [
      "Home",
      "Publishing",
      "Inbox",
      "Cases",
      "Reports",
      "Listening",
      "Media",
      "Settings",
    ]) {
      await expect(nav.getByRole("link", { name: label })).toBeVisible();
    }
    await expect(
      page.getByRole("button", { name: "Notifications" }),
    ).toBeVisible();
    await expect(page.getByRole("searchbox", { name: /Search/ })).toBeVisible();

    await nav.getByRole("link", { name: "Publishing" }).click();
    await expect(
      page.getByRole("heading", { name: "Publishing" }),
    ).toBeVisible();
    await expect(nav.getByRole("link", { name: "Publishing" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("dark mode and the collapsible sidebar", async ({ browser }) => {
    const page = await ownerPage(browser);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.keyboard.press("Escape");

    // Desktop: collapse to icons and back.
    const sidebar = page.locator("[data-slot=sidebar]").first();
    await page.getByRole("button", { name: "Toggle Sidebar" }).click();
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    await page.getByRole("button", { name: "Toggle Sidebar" }).click();
    await expect(sidebar).toHaveAttribute("data-state", "expanded");

    // Mobile: the sidebar is a sheet that opens from the top bar.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
    await page.getByRole("button", { name: "Toggle Sidebar" }).click();
    const mobileNav = page.getByRole("navigation", { name: "Main" });
    await mobileNav.getByRole("link", { name: "Inbox" }).click();
    await page.waitForURL("**/app/inbox");
    await expect(mobileNav).toBeHidden();
  });

  test("owner manages settings", async ({ browser }) => {
    // Walks through six pages; the dev server compiles each on first visit.
    test.setTimeout(180_000);
    const page = await ownerPage(browser);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Settings" })
      .click();
    await page.waitForURL("**/app/settings/general");

    // General: rename the workspace; the top bar follows.
    await page.getByLabel("Workspace name").fill(`${workspaceName} HQ`);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("current-workspace")).toHaveText(
      `${workspaceName} HQ`,
    );

    // Groups
    await openSettings(page, "Groups");
    await page.getByLabel("Group name").fill("Brand A");
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(
      page.getByRole("cell", { name: "Brand A", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Rename Brand A" }).click();
    const rename = page.getByRole("dialog", { name: "Rename group" });
    await rename.getByLabel("Group name").fill("Brand B");
    await rename.getByRole("button", { name: "Save name" }).click();
    await expect(
      page.getByRole("cell", { name: "Brand B", exact: true }),
    ).toBeVisible();

    // Tags: a campaign limited to one group, archived and restored.
    await openSettings(page, "Tags");
    await page.getByRole("button", { name: "New tag" }).click();
    const tagDialog = page.getByRole("dialog", { name: "New tag" });
    await tagDialog.getByLabel("Text").fill("Spring sale");
    await tagDialog.getByLabel("Type").selectOption("CAMPAIGN");
    await tagDialog
      .getByRole("checkbox", { name: "Available in any group" })
      .click();
    await tagDialog.getByRole("button", { name: "Create tag" }).click();
    await expect(
      tagDialog.getByText("Choose at least one group"),
    ).toBeVisible();
    await tagDialog.getByRole("checkbox", { name: "Brand B" }).click();
    await tagDialog.getByRole("button", { name: "Create tag" }).click();
    const tagRow = page.getByRole("row", { name: /Spring sale/ });
    await expect(tagRow).toContainText("Campaign");
    await expect(tagRow).toContainText("Brand B");
    await page.getByRole("button", { name: "Archive Spring sale" }).click();
    await expect(tagRow).toContainText("Archived");
    await page.getByRole("button", { name: "Restore Spring sale" }).click();
    await expect(tagRow).toContainText("Active");

    // Teams: add the owner.
    await openSettings(page, "Teams");
    await page.getByRole("button", { name: "New team" }).click();
    const teamDialog = page.getByRole("dialog", { name: "New team" });
    await teamDialog.getByLabel("Name").fill("Support");
    await teamDialog.getByRole("checkbox", { name: owner.name }).click();
    await teamDialog.getByRole("button", { name: "Create team" }).click();
    await expect(page.getByRole("row", { name: /Support/ })).toContainText(
      owner.name,
    );

    // Queues: link to the team.
    await openSettings(page, "Queues");
    await page.getByRole("button", { name: "New queue" }).click();
    const queueDialog = page.getByRole("dialog", { name: "New queue" });
    await queueDialog.getByLabel("Name").fill("Pricing");
    await queueDialog.getByRole("checkbox", { name: "Support" }).click();
    await queueDialog.getByRole("button", { name: "Create queue" }).click();
    await expect(page.getByRole("row", { name: /Pricing/ })).toContainText(
      "Support",
    );

    // Users: the last owner can't step down.
    await openSettings(page, "Users");
    await page.getByLabel(`Role for ${owner.name}`).selectOption("ADMIN");
    await expect(
      page.getByText("A workspace needs at least one owner."),
    ).toBeVisible();

    // Invite an admin and a viewer; copy their links.
    for (const [key, user, role] of [
      ["admin", admin, "ADMIN"],
      ["viewer", viewer, "VIEWER"],
    ] as const) {
      const inviteForm = page.getByRole("form", { name: "Invite a user" });
      await inviteForm.getByLabel("Email").fill(user.email);
      await inviteForm.getByLabel("Role").selectOption(role);
      await inviteForm.getByRole("button", { name: "Invite" }).click();
      const dialog = page.getByRole("dialog", { name: "Invitation link" });
      await expect(dialog).toContainText("Email sending isn't set up yet");
      links[key] = await dialog.getByLabel("Link").inputValue();
      expect(links[key]).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
      await dialog.getByRole("button", { name: "Close" }).first().click();
      await expect(
        page.getByRole("row", { name: new RegExp(user.email) }),
      ).toBeVisible();
    }

    // Signed in as someone else, the link says so.
    await page.goto(links.viewer);
    await expect(page.getByText("but you're logged in as")).toBeVisible();
  });

  async function acceptAs(browser: Browser, user: TestUser, link: string) {
    const page = await (await browser.newContext()).newPage();
    await page.goto(link);
    await expect(
      page.getByRole("heading", { name: `Join ${workspaceName} HQ` }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Sign up" }).click();
    await page.waitForURL("**/signup?next=*");
    // Invited users come back to the invitation, not onboarding.
    expect(await fillSignUp(page, user, "**/invite/**")).toBe(true);
    await page
      .getByRole("button", { name: `Join ${workspaceName} HQ` })
      .click();
    await page.waitForURL("**/app");
    await expect(page.getByTestId("current-workspace")).toHaveText(
      `${workspaceName} HQ`,
    );
    return page;
  }

  test("an invited admin manages settings but not the audit log", async ({
    browser,
  }) => {
    const page = await acceptAs(browser, admin, links.admin);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Settings" })
      .click();
    const settingsNav = page.getByRole("navigation", { name: "Settings" });
    await expect(settingsNav.getByRole("link", { name: "Tags" })).toBeVisible();
    await expect(
      settingsNav.getByRole("link", { name: "Audit log" }),
    ).toHaveCount(0);

    await page.goto("/app/settings/audit-log");
    await expect(
      page.getByText("Only owners can see the audit log."),
    ).toBeVisible();

    // A used link can't be used again.
    await page.goto(links.admin);
    await expect(page.getByText("already been used")).toBeVisible();
  });

  test("an invited viewer is read-only", async ({ browser }) => {
    const page = await acceptAs(browser, viewer, links.viewer);
    await expect(
      page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Settings" }),
    ).toHaveCount(0);
    await page.goto("/app/settings/tags");
    await expect(
      page.getByRole("heading", { name: "You don't have access to this page" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "New tag" })).toHaveCount(0);
    await logOut(page);
  });

  test("the owner sees every change in the audit log", async ({ browser }) => {
    const page = await ownerPage(browser);
    await page.goto("/app/settings/audit-log");
    const table = page.getByRole("table");
    for (const label of [
      "Updated workspace settings",
      "Created a group",
      "Renamed a group",
      "Created a tag",
      "Archived a tag",
      "Restored a tag",
      "Created a team",
      "Created a queue",
      "Invited a user",
      "Joined via invitation",
    ]) {
      await expect(table.getByText(label).first()).toBeVisible();
    }
    await expect(table).toContainText(admin.email);
  });
});
