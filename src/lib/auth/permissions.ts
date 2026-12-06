/**
 * Role rules — the ONLY place that decides who may do what. Safe for client
 * (to hide controls) and server (to enforce; see requirePermission).
 *
 * - VIEWER: read-only everywhere.
 * - MEMBER: + publishing, inbox, cases and listening topics.
 * - ADMIN: + workspace settings (general, users, groups, tags, teams, queues),
 *   except billing and deleting the workspace.
 * - OWNER: everything, including billing, deleting the workspace, the audit
 *   log, Settings > System (background jobs and retrying them), and
 *   granting/changing/removing the OWNER role.
 */
import { hasRole, type Role, ROLES } from "./roles";

/** Minimum role for each permission. */
export const PERMISSION_MIN_ROLE = {
  "workspace.view": "VIEWER",
  "publishing.manage": "MEMBER",
  "inbox.manage": "MEMBER",
  "cases.manage": "MEMBER",
  "listening.manage": "MEMBER",
  "settings.manage": "ADMIN",
  "members.manage": "ADMIN",
  "billing.manage": "OWNER",
  "workspace.delete": "OWNER",
  "auditLog.view": "OWNER",
  "system.manage": "OWNER",
} as const satisfies Record<string, Role>;

export type Permission = keyof typeof PERMISSION_MIN_ROLE;

export const PERMISSIONS = Object.keys(PERMISSION_MIN_ROLE) as Permission[];

export function can(role: Role, permission: Permission): boolean {
  return hasRole(role, PERMISSION_MIN_ROLE[permission]);
}

/**
 * Roles `actorRole` may hand out (invite with, or change someone to).
 * Only an OWNER may grant OWNER.
 */
export function assignableRoles(actorRole: Role): Role[] {
  if (!can(actorRole, "members.manage")) return [];
  return ROLES.filter((role) => role !== "OWNER" || actorRole === "OWNER");
}

export function canAssignRole(actorRole: Role, role: Role): boolean {
  return assignableRoles(actorRole).includes(role);
}

/**
 * Whether `actorRole` may change the role of, or remove, a member whose
 * current role is `memberRole`. Only an OWNER may act on an OWNER.
 * (Keeping at least one OWNER is checked separately, with the database.)
 */
export function canManageMember(actorRole: Role, memberRole: Role): boolean {
  if (!can(actorRole, "members.manage")) return false;
  return memberRole !== "OWNER" || actorRole === "OWNER";
}
