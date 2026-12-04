import type { Page } from "@playwright/test";

import type { newTestUser } from "./test-users";

export type TestUser = ReturnType<typeof newTestUser>;

/**
 * Fills the sign-up form (the page must already be on /signup). Returns
 * false if Supabase wants the email confirmed first (no session).
 */
export async function fillSignUp(
  page: Page,
  user: TestUser,
  expectUrl = "**/onboarding",
) {
  await page.getByLabel("Full name").fill(user.name);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Create account" }).click();
  const outcome = await Promise.race([
    page.waitForURL(expectUrl).then(() => "session" as const),
    page
      .getByRole("heading", { name: "Check your email" })
      .waitFor()
      .then(() => "check-email" as const),
  ]);
  return outcome === "session";
}

export async function signUp(page: Page, user: TestUser) {
  await page.goto("/signup");
  return fillSignUp(page, user);
}

export async function logIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/** Log out lives in the account menu in the top bar. */
export async function logOut(page: Page) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await page.waitForURL("**/login");
}

export async function createWorkspace(page: Page, name: string) {
  await page.getByLabel("Workspace name").fill(name);
  await page.getByRole("button", { name: /Create workspace/ }).click();
  await page.waitForURL("**/app");
}
