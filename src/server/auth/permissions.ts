import "server-only";

import { can, type Permission } from "@/lib/auth/permissions";

import { requireWorkspaceMember, type WorkspaceContext } from "./access";
import { AccessError } from "./errors";

/**
 * requireWorkspaceMember plus a check from the permissions module
 * (src/lib/auth/permissions.ts). Throws AccessError("FORBIDDEN") when the
 * user's role in the current workspace does not allow `permission`.
 */
export async function requirePermission(
  permission: Permission,
): Promise<WorkspaceContext> {
  const ctx = await requireWorkspaceMember();
  if (!can(ctx.role, permission)) throw new AccessError("FORBIDDEN");
  return ctx;
}
