import "server-only";

import { type Db, resolveDb } from "./db";

export async function listGroups(workspaceId: string, db?: Db) {
  return resolveDb(db).group.findMany({
    where: { workspaceId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      createdAt: true,
      profiles: { select: { profileId: true } },
    },
  });
}

export async function findGroup(workspaceId: string, groupId: string, db?: Db) {
  return resolveDb(db).group.findFirst({
    where: { workspaceId, id: groupId },
    select: { id: true, name: true },
  });
}

export async function countGroups(
  workspaceId: string,
  groupIds: string[],
  db?: Db,
): Promise<number> {
  if (groupIds.length === 0) return 0;
  return resolveDb(db).group.count({
    where: { workspaceId, id: { in: groupIds } },
  });
}

export async function createGroup(
  workspaceId: string,
  input: { name: string },
  db?: Db,
) {
  return resolveDb(db).group.create({
    data: { workspaceId, name: input.name },
    select: { id: true, name: true },
  });
}

export async function renameGroup(
  workspaceId: string,
  groupId: string,
  name: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).group.updateMany({
    where: { workspaceId, id: groupId },
    data: { name },
  });
  return count;
}

/** What still uses a group. Deleting it would delete or orphan these. */
export async function groupUsage(
  workspaceId: string,
  groupId: string,
  db?: Db,
) {
  const client = resolveDb(db);
  const where = { workspaceId, groupId };
  const [posts, topics, cases] = await Promise.all([
    client.publishingPost.count({ where }),
    client.topic.count({ where }),
    client.case.count({ where }),
  ]);
  return { posts, topics, cases };
}

/** Deletes a group; profile and tag links to it go with it (cascade). */
export async function deleteGroup(
  workspaceId: string,
  groupId: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).group.deleteMany({
    where: { workspaceId, id: groupId },
  });
  return count;
}

/** Replaces the profiles in a group. Callers check the ids first. */
export async function setGroupProfiles(
  workspaceId: string,
  groupId: string,
  profileIds: string[],
  db?: Db,
) {
  const client = resolveDb(db);
  await client.socialProfileGroup.deleteMany({
    where: { workspaceId, groupId },
  });
  if (profileIds.length > 0) {
    await client.socialProfileGroup.createMany({
      data: profileIds.map((profileId) => ({
        workspaceId,
        groupId,
        profileId,
      })),
    });
  }
}
