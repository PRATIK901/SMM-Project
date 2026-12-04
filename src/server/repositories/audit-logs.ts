import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import { type Db, resolveDb } from "./db";

export type AuditAction = "auth.sign_up" | "auth.sign_in" | "workspace.created";

export interface AuditEntry {
  /** Null only for account-level events outside any workspace. */
  workspaceId: string | null;
  actorId: string | null;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export async function recordAuditLog(entry: AuditEntry, db?: Db) {
  return resolveDb(db).auditLog.create({
    data: {
      workspaceId: entry.workspaceId,
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata,
    },
    select: { id: true },
  });
}

/** A workspace's audit log. Never includes account-level (null) rows. */
export async function listAuditLogs(
  workspaceId: string,
  options: { take?: number } = {},
  db?: Db,
) {
  return resolveDb(db).auditLog.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    take: options.take ?? 50,
    select: {
      id: true,
      action: true,
      entityType: true,
      entityId: true,
      actorId: true,
      createdAt: true,
    },
  });
}
