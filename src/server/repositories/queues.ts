import "server-only";

import { type Db, resolveDb } from "./db";

export interface QueueData {
  name: string;
  description: string | null;
  autoAssign?: boolean;
}

export async function listQueues(workspaceId: string, db?: Db) {
  return resolveDb(db).queue.findMany({
    where: { workspaceId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      description: true,
      autoAssign: true,
      teams: { select: { teamId: true } },
    },
  });
}

export async function findQueue(workspaceId: string, queueId: string, db?: Db) {
  return resolveDb(db).queue.findFirst({
    where: { workspaceId, id: queueId },
    select: { id: true, name: true },
  });
}

export async function createQueue(
  workspaceId: string,
  data: QueueData,
  db?: Db,
) {
  return resolveDb(db).queue.create({
    data: { workspaceId, ...data },
    select: { id: true, name: true },
  });
}

export async function updateQueue(
  workspaceId: string,
  queueId: string,
  data: QueueData,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).queue.updateMany({
    where: { workspaceId, id: queueId },
    data,
  });
  return count;
}

/** Replaces a queue's teams (the doc's associated_teams). */
export async function setQueueTeams(
  workspaceId: string,
  queueId: string,
  teamIds: string[],
  db?: Db,
) {
  const client = resolveDb(db);
  await client.queueTeam.deleteMany({ where: { workspaceId, queueId } });
  if (teamIds.length > 0) {
    await client.queueTeam.createMany({
      data: teamIds.map((teamId) => ({ workspaceId, queueId, teamId })),
    });
  }
}

export async function countQueueCases(
  workspaceId: string,
  queueId: string,
  db?: Db,
): Promise<number> {
  return resolveDb(db).case.count({ where: { workspaceId, queueId } });
}

export async function deleteQueue(
  workspaceId: string,
  queueId: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).queue.deleteMany({
    where: { workspaceId, id: queueId },
  });
  return count;
}
