/**
 * Deletes every account the e2e tests created (emails matching
 * E2E_EMAIL_PATTERN): their workspaces (with memberships, subscriptions and
 * audit entries), their account-level audit entries, our User rows, and the
 * Supabase auth users. Uses DATABASE_URL; the connection role can manage
 * Supabase's auth.users table.
 */
import { config } from "dotenv";
import pg from "pg";

import { E2E_EMAIL_PATTERN } from "./test-users";

export default async function globalTeardown() {
  config({ path: [".env.local", ".env"], quiet: true });
  if (!process.env.DATABASE_URL || process.env.PLAYWRIGHT_BASE_URL) return;

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    const users = await client.query<{ id: string }>(
      `SELECT id FROM "users" WHERE email LIKE $1`,
      [E2E_EMAIL_PATTERN],
    );
    const ids = users.rows.map((r) => r.id);
    if (ids.length > 0) {
      // Only workspaces where every member is an e2e user.
      await client.query(
        `DELETE FROM "workspaces" w
          WHERE EXISTS (SELECT 1 FROM "memberships" m WHERE m."workspaceId" = w.id AND m."userId" = ANY($1::uuid[]))
            AND NOT EXISTS (SELECT 1 FROM "memberships" m WHERE m."workspaceId" = w.id AND NOT (m."userId" = ANY($1::uuid[])))`,
        [ids],
      );
      await client.query(
        `DELETE FROM "audit_logs" WHERE "actorId" = ANY($1::uuid[])`,
        [ids],
      );
      await client.query(`DELETE FROM "users" WHERE id = ANY($1::uuid[])`, [
        ids,
      ]);
    }
    await client.query(`DELETE FROM auth.users WHERE email LIKE $1`, [
      E2E_EMAIL_PATTERN,
    ]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}
