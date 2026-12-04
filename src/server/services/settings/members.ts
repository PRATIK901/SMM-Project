import "server-only";

import { canAssignRole, canManageMember } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/roles";
import { UserError } from "@/server/user-error";
import { getDb } from "@/server/db";
import {
  deleteMembership,
  findMember,
  lockOwnerCount,
  updateMemberRole,
} from "@/server/repositories/memberships";

import { type Actor, audit } from "../actor";

export const LAST_OWNER_ERROR =
  "A workspace needs at least one owner. Make someone else an owner first.";
export const OWNER_ONLY_ERROR = "Only an owner can change or remove an owner.";
export const GRANT_OWNER_ERROR = "Only an owner can make someone an owner.";
const NOT_A_MEMBER = "That person is no longer a member of this workspace.";

/**
 * Changes a member's role. Rules (src/lib/auth/permissions.ts): only owners
 * act on owners or grant OWNER, and the last owner cannot be demoted.
 */
export async function changeMemberRole(
  actor: Actor,
  input: { userId: string; role: Role },
) {
  return getDb().$transaction(async (tx) => {
    const target = await findMember(actor.workspaceId, input.userId, tx);
    if (!target) throw new UserError(NOT_A_MEMBER);
    if (target.role === input.role) return { changed: false };
    if (!canManageMember(actor.role, target.role)) {
      throw new UserError(OWNER_ONLY_ERROR);
    }
    if (!canAssignRole(actor.role, input.role)) {
      throw new UserError(GRANT_OWNER_ERROR);
    }
    if (target.role === "OWNER") {
      const owners = await lockOwnerCount(actor.workspaceId, tx);
      if (owners <= 1) throw new UserError(LAST_OWNER_ERROR);
    }
    await updateMemberRole(actor.workspaceId, input.userId, input.role, tx);
    await audit(
      tx,
      actor,
      "member.role_changed",
      { type: "user", id: input.userId },
      { email: target.user.email, from: target.role, to: input.role },
    );
    return { changed: true };
  });
}

/**
 * Removes a member from the workspace (their team memberships go too). A
 * member removing themselves is recorded as "left".
 */
export async function removeMember(actor: Actor, input: { userId: string }) {
  return getDb().$transaction(async (tx) => {
    const target = await findMember(actor.workspaceId, input.userId, tx);
    if (!target) throw new UserError(NOT_A_MEMBER);
    const self = input.userId === actor.userId;
    if (!self && !canManageMember(actor.role, target.role)) {
      throw new UserError(OWNER_ONLY_ERROR);
    }
    if (target.role === "OWNER") {
      const owners = await lockOwnerCount(actor.workspaceId, tx);
      if (owners <= 1) throw new UserError(LAST_OWNER_ERROR);
    }
    await deleteMembership(actor.workspaceId, input.userId, tx);
    await audit(
      tx,
      actor,
      self ? "member.left" : "member.removed",
      { type: "user", id: input.userId },
      { email: target.user.email, role: target.role },
    );
    return { self };
  });
}
