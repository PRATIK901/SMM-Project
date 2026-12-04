/**
 * Accounts created by the e2e tests. They all match E2E_EMAIL_PATTERN, which
 * global-teardown.ts uses to delete them (and their workspaces) after a run.
 * example.com is reserved (RFC 2606): mail to it never reaches anyone.
 */
import { randomUUID } from "node:crypto";

export const E2E_EMAIL_DOMAIN = process.env.E2E_EMAIL_DOMAIN || "example.com";
export const E2E_EMAIL_PREFIX = "e2e-";

/** SQL LIKE pattern matching every e2e account. */
export const E2E_EMAIL_PATTERN = `${E2E_EMAIL_PREFIX}%@${E2E_EMAIL_DOMAIN}`;

export function newTestUser(label: string) {
  const id = randomUUID().slice(0, 8);
  return {
    name: `E2E ${label}`,
    email: `${E2E_EMAIL_PREFIX}${label}-${id}@${E2E_EMAIL_DOMAIN}`,
    password: `E2e-${randomUUID()}`,
  };
}
