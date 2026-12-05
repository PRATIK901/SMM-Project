import "server-only";

import type { Role } from "@/lib/auth/roles";

import { type Db, resolveDb } from "./db";

const pendingWhere = (now: Date) => ({
  acceptedAt: null,
  revokedAt: null,
  expiresAt: { gt: now },
});

export async function createInvitation(
  input: {
    workspaceId: string;
    email: string;
    role: Role;
    tokenHash: string;
    expiresAt: Date;
    invitedById: string;
  },
  db?: Db,
) {
  return resolveDb(db).invitation.create({
    data: input,
    select: { id: true, email: true, role: true, expiresAt: true },
  });
}

/** Pending invitations of one workspace (not accepted, revoked or expired). */
export async function listPendingInvitations(
  workspaceId: string,
  now: Date,
  db?: Db,
) {
  return resolveDb(db).invitation.findMany({
    where: { workspaceId, ...pendingWhere(now) },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      email: true,
      role: true,
      expiresAt: true,
      createdAt: true,
      invitedBy: { select: { name: true, email: true } },
    },
  });
}

/** Revokes every open (not accepted or revoked) invitation for an email. */
export async function revokeOpenInvitationsForEmail(
  workspaceId: string,
  email: string,
  now: Date,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).invitation.updateMany({
    where: { workspaceId, email, acceptedAt: null, revokedAt: null },
    data: { revokedAt: now },
  });
  return count;
}

export async function findOpenInvitation(
  workspaceId: string,
  invitationId: string,
  db?: Db,
) {
  return resolveDb(db).invitation.findFirst({
    where: { workspaceId, id: invitationId, acceptedAt: null, revokedAt: null },
    select: { id: true, email: true, role: true, expiresAt: true },
  });
}

/** Returns 1 if an open invitation was revoked, 0 otherwise. */
export async function revokeInvitation(
  workspaceId: string,
  invitationId: string,
  now: Date,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).invitation.updateMany({
    where: { workspaceId, id: invitationId, acceptedAt: null, revokedAt: null },
    data: { revokedAt: now },
  });
  return count;
}

/** New token and expiry for an open (possibly expired) invitation. */
export async function renewInvitation(
  workspaceId: string,
  invitationId: string,
  input: { tokenHash: string; expiresAt: Date },
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).invitation.updateMany({
    where: { workspaceId, id: invitationId, acceptedAt: null, revokedAt: null },
    data: input,
  });
  return count;
}

/**
 * Looks an invitation up by its token hash. This is the one lookup that is
 * not scoped by workspace: the secret token itself is the scope, and the
 * result tells the caller which workspace it belongs to.
 */
export async function findInvitationByTokenHash(tokenHash: string, db?: Db) {
  return resolveDb(db).invitation.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      workspaceId: true,
      email: true,
      role: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
      workspace: { select: { name: true } },
    },
  });
}

/**
 * Marks a still-pending invitation accepted. Returns 0 if it was accepted,
 * revoked or expired in the meantime (so it can be used only once).
 */
export async function markInvitationAccepted(
  workspaceId: string,
  invitationId: string,
  userId: string,
  now: Date,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).invitation.updateMany({
    where: { workspaceId, id: invitationId, ...pendingWhere(now) },
    data: { acceptedAt: now, acceptedById: userId },
  });
  return count;
}

/**
 * Deletes the workspace's invitations that can no longer be used: expired
 * or revoked and never accepted. Accepted ones are kept as history.
 */
export async function deleteDeadInvitations(
  workspaceId: string,
  now: Date,
  db?: Db,
) {
  const { count } = await resolveDb(db).invitation.deleteMany({
    where: {
      workspaceId,
      acceptedAt: null,
      OR: [{ expiresAt: { lte: now } }, { revokedAt: { not: null } }],
    },
  });
  return count;
}
