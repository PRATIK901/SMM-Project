import "server-only";

import { type Db, resolveDb } from "./db";

export interface TeamData {
  name: string;
  description: string | null;
}

export async function listTeams(workspaceId: string, db?: Db) {
  return resolveDb(db).team.findMany({
    where: { workspaceId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      description: true,
      members: {
        orderBy: { createdAt: "asc" },
        select: {
          userId: true,
          membership: {
            select: { user: { select: { name: true, email: true } } },
          },
        },
      },
      queues: { select: { queueId: true } },
    },
  });
}

export async function findTeam(workspaceId: string, teamId: string, db?: Db) {
  return resolveDb(db).team.findFirst({
    where: { workspaceId, id: teamId },
    select: { id: true, name: true },
  });
}

export async function countTeams(
  workspaceId: string,
  teamIds: string[],
  db?: Db,
): Promise<number> {
  if (teamIds.length === 0) return 0;
  return resolveDb(db).team.count({
    where: { workspaceId, id: { in: teamIds } },
  });
}

export async function createTeam(workspaceId: string, data: TeamData, db?: Db) {
  return resolveDb(db).team.create({
    data: { workspaceId, ...data },
    select: { id: true, name: true },
  });
}

export async function updateTeam(
  workspaceId: string,
  teamId: string,
  data: TeamData,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).team.updateMany({
    where: { workspaceId, id: teamId },
    data,
  });
  return count;
}

/** Deletes a team; its queue links and member list go with it (cascade). */
export async function deleteTeam(
  workspaceId: string,
  teamId: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).team.deleteMany({
    where: { workspaceId, id: teamId },
  });
  return count;
}

export async function listTeamMemberIds(
  workspaceId: string,
  teamId: string,
  db?: Db,
): Promise<string[]> {
  const rows = await resolveDb(db).teamMember.findMany({
    where: { workspaceId, teamId },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/** Replaces a team's members. Callers check they are workspace members. */
export async function setTeamMembers(
  workspaceId: string,
  teamId: string,
  userIds: string[],
  db?: Db,
) {
  const client = resolveDb(db);
  await client.teamMember.deleteMany({ where: { workspaceId, teamId } });
  if (userIds.length > 0) {
    await client.teamMember.createMany({
      data: userIds.map((userId) => ({ workspaceId, teamId, userId })),
    });
  }
}
