import { expect, type Page, test } from "@playwright/test";
import pg from "pg";

import { newTestUser } from "./test-users";

/** Signs up through the UI. Returns false if Supabase wants email confirmation. */
async function signUp(page: Page, user: ReturnType<typeof newTestUser>) {
  await page.goto("/signup");
  await page.getByLabel("Full name").fill(user.name);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Create account" }).click();
  const outcome = await Promise.race([
    page.waitForURL("**/onboarding").then(() => "session" as const),
    page
      .getByRole("heading", { name: "Check your email" })
      .waitFor()
      .then(() => "check-email" as const),
  ]);
  return outcome === "session";
}

async function logIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test.describe("protected routes", () => {
  test("signed-out visitors are sent to /login with a return URL", async ({
    page,
  }) => {
    await page.goto("/app/settings?tab=team");
    await expect(page).toHaveURL("/login?next=%2Fapp%2Fsettings%3Ftab%3Dteam");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();

    await page.goto("/onboarding");
    await expect(page).toHaveURL("/login?next=%2Fonboarding");
  });

  test("forms show validation errors", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter your name.")).toBeVisible();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});

test.describe("account lifecycle", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ timezoneId: "Asia/Kolkata" });

  const user = newTestUser("lifecycle");
  const workspaceName = `E2E Workspace ${Date.now()}`;

  test("sign up and create a workspace", async ({ page }) => {
    const gotSession = await signUp(page, user);
    test.skip(
      !gotSession,
      "Supabase email confirmation is ON: sign-up correctly shows 'Check your email'.",
    );

    await expect(
      page.getByRole("heading", { name: "Create your workspace" }),
    ).toBeVisible();
    // Defaults to the browser's time zone (Chrome may report the older IANA
    // alias "Asia/Calcutta" for "Asia/Kolkata"; both are valid).
    await expect(page.getByLabel("Time zone")).toHaveValue(
      /^Asia\/(Kolkata|Calcutta)$/,
    );
    await page.getByLabel("Workspace name").fill(workspaceName);
    await page.getByRole("button", { name: /Create workspace/ }).click();

    await page.waitForURL("**/app");
    await expect(page.getByTestId("current-workspace")).toHaveText(
      workspaceName,
    );
    await expect(
      page.getByRole("heading", { name: `Welcome, ${user.name}` }),
    ).toBeVisible();
    await expect(page.getByText("Status: trialing")).toBeVisible();
  });

  test("log out", async ({ page }) => {
    await page.goto("/login");
    await logIn(page, user.email, user.password);
    await page.waitForURL("**/app");

    await page.getByRole("button", { name: "Log out" }).click();
    await page.waitForURL("**/login");

    await page.goto("/app");
    await expect(page).toHaveURL("/login");
  });

  test("log in rejects a wrong password", async ({ page }) => {
    await page.goto("/login");
    await logIn(page, user.email, "not-the-password");
    // (Next.js also renders a role="alert" route announcer, so match the text.)
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Incorrect email or password." }),
    ).toBeVisible();
    await expect(page).toHaveURL("/login");
  });

  test("log in returns to the page that was requested", async ({ page }) => {
    await page.goto("/app?from=e2e");
    await expect(page).toHaveURL("/login?next=%2Fapp%3Ffrom%3De2e");
    await logIn(page, user.email, user.password);
    await page.waitForURL("**/app?from=e2e");
    await expect(page.getByTestId("current-workspace")).toHaveText(
      workspaceName,
    );

    // A signed-in user visiting /login goes straight to the app.
    await page.goto("/login");
    await page.waitForURL("**/app");
  });

  test("switch between workspaces", async ({ page }) => {
    await page.goto("/login");
    await logIn(page, user.email, user.password);
    await page.waitForURL("**/app");

    // Create a second workspace; it becomes the current one.
    await page.getByRole("link", { name: "Create another workspace" }).click();
    await page.getByLabel("Workspace name").fill(`${workspaceName} Two`);
    await page.getByRole("button", { name: /Create workspace/ }).click();
    await page.waitForURL("**/app");
    await expect(page.getByTestId("current-workspace")).toHaveText(
      `${workspaceName} Two`,
    );

    // With two workspaces the switcher is a menu.
    await page.getByRole("button", { name: "Switch workspace" }).click();
    await page
      .getByRole("menuitem", { name: workspaceName, exact: true })
      .click();
    await expect(page.getByTestId("current-workspace")).toHaveText(
      workspaceName,
    );

    // The choice is remembered (cookie) across a reload.
    await page.reload();
    await expect(page.getByTestId("current-workspace")).toHaveText(
      workspaceName,
    );
  });

  test("sign-up, sign-ins and workspace creation are in the audit log", async () => {
    const client = new pg.Client({
      connectionString: process.env.DATABASE_URL,
    });
    await client.connect();
    try {
      const { rows } = await client.query<{
        action: string;
        workspace: boolean;
      }>(
        `SELECT a.action, a."workspaceId" IS NOT NULL AS workspace
           FROM audit_logs a JOIN users u ON u.id = a."actorId"
          WHERE u.email = $1 ORDER BY a."createdAt"`,
        [user.email],
      );
      const actions = rows.map((r) => r.action);
      expect(actions[0]).toBe("auth.sign_up");
      expect(actions.filter((a) => a === "workspace.created")).toHaveLength(2);
      expect(
        actions.filter((a) => a === "auth.sign_in").length,
      ).toBeGreaterThanOrEqual(2);
      // Account events have no workspace; workspace events do.
      for (const row of rows) {
        expect(row.workspace).toBe(row.action === "workspace.created");
      }
    } finally {
      await client.end();
    }
  });
});
