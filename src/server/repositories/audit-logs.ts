import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { AuditAction } from "@/lib/audit/actions";

import { type Db, resolveDb } from "./db";

export type { AuditAction };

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

/** Several entries in one insert (e.g. one per message of a bulk action). */
export async function recordAuditLogs(entries: AuditEntry[], db?: Db) {
  if (entries.length === 0) return 0;
  const { count } = await resolveDb(db).auditLog.createMany({
    data: entries.map((entry) => ({
      workspaceId: entry.workspaceId,
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata,
    })),
  });
  return count;
}

/**
 * A workspace's audit log, newest first. Never includes account-level (null)
 * rows. `before` pages backwards: pass the last row's createdAt and id.
 */
export async function listAuditLogs(
  workspaceId: string,
  options: { take?: number; before?: { createdAt: Date; id: string } } = {},
  db?: Db,
) {
  const { before } = options;
  return resolveDb(db).auditLog.findMany({
    where: {
      workspaceId,
      ...(before
        ? {
            OR: [
              { createdAt: { lt: before.createdAt } },
              { createdAt: before.createdAt, id: { lt: before.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.take ?? 50,
    select: {
      id: true,
      action: true,
      entityType: true,
      entityId: true,
      actorId: true,
      metadata: true,
      createdAt: true,
      actor: { select: { name: true, email: true } },
    },
  });
}
