import "server-only";

import type { AuthIdentity } from "@/server/auth/session";
import { recordAuditLog } from "@/server/repositories/audit-logs";
import {
  type AppUser,
  findUserByAuthId,
  upsertUserFromAuth,
} from "@/server/repositories/users";

/**
 * Makes sure our User row exists for a Supabase user. The first time (a
 * sign-up), it is created and "auth.sign_up" is written to the audit log.
 */
export async function syncUser(
  identity: AuthIdentity,
): Promise<{ user: AppUser; created: boolean }> {
  const result = await upsertUserFromAuth({
    authUserId: identity.authUserId,
    email: identity.email,
    name: identity.name,
  });
  if (result.created) {
    await recordAuditLog({
      workspaceId: null,
      actorId: result.user.id,
      action: "auth.sign_up",
      entityType: "user",
      entityId: result.user.id,
      metadata: { provider: identity.provider },
    });
  }
  return result;
}

/** Looks the user up, creating the row if it is missing (e.g. first visit). */
export async function getOrCreateUser(
  identity: AuthIdentity,
): Promise<AppUser> {
  const existing = await findUserByAuthId(identity.authUserId);
  if (existing) return existing;
  return (await syncUser(identity)).user;
}

export async function recordSignIn(user: AppUser, provider: string | null) {
  await recordAuditLog({
    workspaceId: null,
    actorId: user.id,
    action: "auth.sign_in",
    entityType: "user",
    entityId: user.id,
    metadata: { provider },
  });
}
