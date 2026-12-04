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

/** Members of a workspace with their user details (Users settings page). */
export async function listMembers(workspaceId: string, db?: Db) {
  return resolveDb(db).membership.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "asc" },
    select: {
      userId: true,
      role: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });
}

export async function countOwners(workspaceId: string, db?: Db) {
  return resolveDb(db).membership.count({
    where: { workspaceId, role: "OWNER" },
  });
}

/** Returns how many rows changed (0 if the user is not a member). */
export async function updateMemberRole(
  workspaceId: string,
  userId: string,
  role: Role,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).membership.updateMany({
    where: { workspaceId, userId },
    data: { role },
  });
  return count;
}

/** Removes a member (and, by cascade, their team memberships). */
export async function deleteMembership(
  workspaceId: string,
  userId: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).membership.deleteMany({
    where: { workspaceId, userId },
  });
  return count;
}

/** How many of `userIds` are members of the workspace. */
export async function countMembers(
  workspaceId: string,
  userIds: string[],
  db?: Db,
): Promise<number> {
  if (userIds.length === 0) return 0;
  return resolveDb(db).membership.count({
    where: { workspaceId, userId: { in: userIds } },
  });
}

/**
 * Counts the workspace's owners and locks their rows until the transaction
 * ends, so two concurrent changes cannot both remove "another" owner and
 * leave the workspace with none. Call inside a transaction.
 */
export async function lockOwnerCount(
  workspaceId: string,
  db: Db,
): Promise<number> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "memberships"
    WHERE "workspaceId" = ${workspaceId}::uuid AND "role" = 'OWNER'
    FOR UPDATE`;
  return rows.length;
}

/** The membership of the user with this email, if they are a member. */
export async function findMemberByEmail(
  workspaceId: string,
  email: string,
  db?: Db,
) {
  return resolveDb(db).membership.findFirst({
    where: {
      workspaceId,
      user: { email: { equals: email, mode: "insensitive" } },
    },
    select: { userId: true, role: true },
  });
}

/** A member's role and contact details, or null if not a member. */
export async function findMember(workspaceId: string, userId: string, db?: Db) {
  return resolveDb(db).membership.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: {
      userId: true,
      role: true,
      user: { select: { name: true, email: true } },
    },
  });
}
