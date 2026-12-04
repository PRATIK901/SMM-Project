import "server-only";

import { type Db, resolveDb } from "./db";

/** A workspace's social profiles (for pickers, e.g. group assignment). */
export async function listProfileOptions(workspaceId: string, db?: Db) {
  return resolveDb(db).socialProfile.findMany({
    where: { workspaceId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, networkType: true },
  });
}

export async function countProfiles(
  workspaceId: string,
  profileIds: string[],
  db?: Db,
): Promise<number> {
  if (profileIds.length === 0) return 0;
  return resolveDb(db).socialProfile.count({
    where: { workspaceId, id: { in: profileIds } },
  });
}
