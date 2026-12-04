import "server-only";

import { type Db, resolveDb } from "./db";

/** Creates a tenant. The workspace id becomes the scope for everything else. */
export async function createWorkspace(
  input: { name: string; slug: string; timezone: string; planId: string },
  db?: Db,
) {
  return resolveDb(db).workspace.create({
    data: input,
    select: { id: true, name: true, slug: true, timezone: true },
  });
}

export async function findWorkspace(workspaceId: string, db?: Db) {
  return resolveDb(db).workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, name: true, slug: true, timezone: true },
  });
}

export async function isSlugTaken(slug: string, db?: Db): Promise<boolean> {
  const found = await resolveDb(db).workspace.findUnique({
    where: { slug },
    select: { id: true },
  });
  return found !== null;
}

export async function updateWorkspaceSettings(
  workspaceId: string,
  input: { name: string; timezone: string },
  db?: Db,
) {
  return resolveDb(db).workspace.update({
    where: { id: workspaceId },
    data: input,
    select: { id: true, name: true, timezone: true },
  });
}
