import "server-only";

import { cache } from "react";

import { hasRole, type Role } from "@/lib/auth/roles";
import {
  listMembershipsForUser,
  type MembershipWithWorkspace,
} from "@/server/repositories/memberships";
import type { AppUser } from "@/server/repositories/users";
import { getOrCreateUser } from "@/server/services/account";

import { AccessError } from "./errors";
import { getAuthIdentity } from "./session";
import { readWorkspaceCookie } from "./workspace-cookie";

export interface WorkspaceContext {
  user: AppUser;
  workspace: MembershipWithWorkspace["workspace"];
  role: Role;
  /** All workspaces the user belongs to (for the switcher). */
  memberships: MembershipWithWorkspace[];
}

/**
 * The signed-in user (our User row), or null. Deduplicated per render with
 * React's cache(); Server Actions and Route Handlers re-check every call.
 */
export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  const identity = await getAuthIdentity();
  if (!identity) return null;
  return getOrCreateUser(identity);
});

/** The signed-in user. Throws AccessError("UNAUTHENTICATED") otherwise. */
export async function requireUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) throw new AccessError("UNAUTHENTICATED");
  return user;
}

/**
 * Picks the current workspace: the one in the cookie if the user is still a
 * member of it, otherwise their first workspace. Membership always comes from
 * the database, never from the cookie alone.
 */
export function pickCurrentMembership(
  memberships: MembershipWithWorkspace[],
  cookieWorkspaceId: string | null,
): MembershipWithWorkspace | null {
  return (
    memberships.find((m) => m.workspaceId === cookieWorkspaceId) ??
    memberships[0] ??
    null
  );
}

/**
 * Authorises the current request for the current workspace. Call it at the
 * start of every workspace-scoped Server Action, Route Handler and page.
 *
 * Throws AccessError:
 * - UNAUTHENTICATED: no signed-in user
 * - NO_WORKSPACE: the user belongs to no workspace yet
 * - FORBIDDEN: their role in the current workspace is below `minRole`
 */
export async function requireWorkspaceMember(
  minRole: Role = "VIEWER",
): Promise<WorkspaceContext> {
  const user = await requireUser();
  const memberships = await listMembershipsForUser(user.id);
  const current = pickCurrentMembership(
    memberships,
    await readWorkspaceCookie(),
  );
  if (!current) throw new AccessError("NO_WORKSPACE");
  if (!hasRole(current.role, minRole)) throw new AccessError("FORBIDDEN");
  return {
    user,
    workspace: current.workspace,
    role: current.role,
    memberships,
  };
}
