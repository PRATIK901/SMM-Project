import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { AuditAction } from "@/lib/audit/actions";
import type { Role } from "@/lib/auth/roles";
import type { WorkspaceContext } from "@/server/auth/access";
import { recordAuditLog } from "@/server/repositories/audit-logs";
import type { Db } from "@/server/repositories/db";

/** Who is acting, in which workspace, with which role. */
export interface Actor {
  workspaceId: string;
  userId: string;
  role: Role;
}

export function actorFrom(ctx: WorkspaceContext): Actor {
  return { workspaceId: ctx.workspace.id, userId: ctx.user.id, role: ctx.role };
}

/** Writes an audit entry for `actor` in their workspace. */
export function audit(
  db: Db,
  actor: Actor,
  action: AuditAction,
  entity: { type: string; id?: string | null },
  metadata?: Prisma.InputJsonValue,
) {
  return recordAuditLog(
    {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action,
      entityType: entity.type,
      entityId: entity.id ?? null,
      metadata,
    },
    db,
  );
}
