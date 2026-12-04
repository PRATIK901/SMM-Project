/**
 * Workspace roles, from most to least powerful. Mirrors the `MembershipRole`
 * enum in prisma/schema.prisma. Safe for client and server.
 */
export const ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"] as const;

export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = {
  OWNER: 4,
  ADMIN: 3,
  MEMBER: 2,
  VIEWER: 1,
};

export function isRole(value: unknown): value is Role {
  return (
    typeof value === "string" && (ROLES as readonly string[]).includes(value)
  );
}

/** True if `role` is at least as powerful as `minRole`. */
export function hasRole(role: Role, minRole: Role): boolean {
  return RANK[role] >= RANK[minRole];
}

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  MEMBER: "Member",
  VIEWER: "Viewer",
};
