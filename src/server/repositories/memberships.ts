import "server-only";

import type { Role } from "@/lib/auth/roles";

import { type Db, resolveDb } from "./db";

export interface MembershipWithWorkspace {
  workspaceId: string;
  role: Role;
  workspace: { id: string; name: string; slug: string; timezone: string };
}

/**
 * The workspaces a user belongs to (for the switcher). Scoped to the user,
 * so it only ever returns that user's own memberships.
 */
export async function listMembershipsForUser(
  userId: string,
  db?: Db,
): Promise<MembershipWithWorkspace[]> {
  return resolveDb(db).membership.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      workspaceId: true,
      role: true,
      workspace: {
        select: { id: true, name: true, slug: true, timezone: true },
      },
    },
  });
}

/** The user's membership in one workspace, or null if they are not a member. */
export async function findMembership(
  workspaceId: string,
  userId: string,
  db?: Db,
): Promise<MembershipWithWorkspace | null> {
  return resolveDb(db).membership.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: {
      workspaceId: true,
      role: true,
      workspace: {
        select: { id: true, name: true, slug: true, timezone: true },
      },
    },
  });
}

export async function createMembership(
  input: { workspaceId: string; userId: string; role: Role },
  db?: Db,
) {
  return resolveDb(db).membership.create({
    data: input,
    select: { id: true, workspaceId: true, userId: true, role: true },
  });
}
