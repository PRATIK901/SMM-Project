import "server-only";

import { UserError } from "@/server/user-error";
import { getDb } from "@/server/db";
import type { Db } from "@/server/repositories/db";
import {
  countQueueCases,
  createQueue,
  deleteQueue,
  findQueue,
  setQueueTeams,
  updateQueue,
} from "@/server/repositories/queues";
import { countTeams } from "@/server/repositories/teams";

import { type Actor, audit } from "../actor";

const NOT_FOUND = "That queue no longer exists.";

export interface QueueInput {
  name: string;
  description: string | null;
  teamIds: string[];
  autoAssign?: boolean;
}

async function checkTeams(actor: Actor, teamIds: string[], db: Db) {
  const unique = [...new Set(teamIds)];
  if ((await countTeams(actor.workspaceId, unique, db)) !== unique.length) {
    throw new UserError(
      "Some of the selected teams no longer exist.",
      "teamIds",
    );
  }
  return unique;
}

export async function createWorkspaceQueue(actor: Actor, input: QueueInput) {
  return getDb().$transaction(async (tx) => {
    const teamIds = await checkTeams(actor, input.teamIds, tx);
    const queue = await createQueue(
      actor.workspaceId,
      {
        name: input.name,
        description: input.description,
        autoAssign: input.autoAssign,
      },
      tx,
    );
    await setQueueTeams(actor.workspaceId, queue.id, teamIds, tx);
    await audit(
      tx,
      actor,
      "queue.created",
      { type: "queue", id: queue.id },
      {
        name: queue.name,
        teams: teamIds.length,
        autoAssign: input.autoAssign,
      },
    );
    return queue;
  });
}

export async function updateWorkspaceQueue(
  actor: Actor,
  input: QueueInput & { id: string },
) {
  await getDb().$transaction(async (tx) => {
    const queue = await findQueue(actor.workspaceId, input.id, tx);
    if (!queue) throw new UserError(NOT_FOUND);
    const teamIds = await checkTeams(actor, input.teamIds, tx);
    await updateQueue(
      actor.workspaceId,
      input.id,
      {
        name: input.name,
        description: input.description,
        autoAssign: input.autoAssign,
      },
      tx,
    );
    await setQueueTeams(actor.workspaceId, input.id, teamIds, tx);
    await audit(
      tx,
      actor,
      "queue.updated",
      { type: "queue", id: queue.id },
      {
        name: input.name,
        teams: teamIds.length,
        autoAssign: input.autoAssign,
      },
    );
  });
}

/** Refused while cases are still in the queue. */
export async function deleteWorkspaceQueue(
  actor: Actor,
  input: { id: string },
) {
  await getDb().$transaction(async (tx) => {
    const queue = await findQueue(actor.workspaceId, input.id, tx);
    if (!queue) throw new UserError(NOT_FOUND);
    const cases = await countQueueCases(actor.workspaceId, input.id, tx);
    if (cases > 0) {
      throw new UserError(
        `"${queue.name}" still has ${cases} case${cases === 1 ? "" : "s"}. Move them to another queue first.`,
      );
    }
    await deleteQueue(actor.workspaceId, input.id, tx);
    await audit(
      tx,
      actor,
      "queue.deleted",
      { type: "queue", id: queue.id },
      {
        name: queue.name,
      },
    );
  });
}
