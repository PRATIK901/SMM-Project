import "server-only";

import { type Db, resolveDb } from "./db";

/**
 * Users are global (one per Supabase auth user), not workspace-owned, so
 * these functions are keyed by the auth user id instead of a workspace.
 */

export interface AppUser {
  id: string;
  authUserId: string;
  email: string;
  name: string | null;
  timezone: string | null;
}

const select = {
  id: true,
  authUserId: true,
  email: true,
  name: true,
  timezone: true,
} as const;

export async function findUserByAuthId(
  authUserId: string,
  db?: Db,
): Promise<AppUser | null> {
  return resolveDb(db).user.findUnique({ where: { authUserId }, select });
}

/**
 * Creates our User row for a Supabase user, or refreshes its email.
 * `created` is true only the first time, which marks a sign-up.
 */
export async function upsertUserFromAuth(
  input: { authUserId: string; email: string; name: string | null },
  db?: Db,
): Promise<{ user: AppUser; created: boolean }> {
  const client = resolveDb(db);
  const existing = await client.user.findUnique({
    where: { authUserId: input.authUserId },
    select,
  });
  if (existing) {
    if (existing.email === input.email) {
      return { user: existing, created: false };
    }
    const user = await client.user.update({
      where: { id: existing.id },
      data: { email: input.email },
      select,
    });
    return { user, created: false };
  }
  const user = await client.user.create({
    data: {
      authUserId: input.authUserId,
      email: input.email,
      name: input.name,
    },
    select,
  });
  return { user, created: true };
}
